#!/bin/bash
set -euo pipefail

# Ship the built APP to NearlyFreeSpeech (code only — not the photos/DB, which
# push.sh publishes from your computer). GitHub Actions runs this on every merge
# to main, after build.sh. See README.md for the one-time server setup.
#
# Params (env):
#   DEPLOY_SSH_HOST    required — member_site@host, or an ssh-config alias
#   DEPLOY_REMOTE_DIR  default /home/protected — where the app + data live

cd "$(dirname "$0")/.."

REMOTE="${DEPLOY_SSH_HOST:?Set DEPLOY_SSH_HOST (member_site@host)}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/home/protected}"
# Keepalives: compiling the DB driver can go quiet for minutes.
SSH="ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for built in backend/dist/index.js backend/frontend-dist/index.html shared/dist; do
  [ -e "$built" ] || { echo "✖ $built missing — run deploy/build.sh first."; exit 1; }
done

echo "🔑 Checking the server…"
# .env and run.sh live only on the server; the app can't start without them.
$SSH "$REMOTE" "test -f '$REMOTE_DIR/.env' && test -x '$REMOTE_DIR/run.sh'" || {
  echo "✖ Can't connect, or .env / run.sh is missing in $REMOTE_DIR (see deploy/README.md)."
  exit 1
}

# Without these the photos wouldn't load: publishing sends them only to R2.
for key in R2_ACCOUNT_ID R2_BUCKET R2_READ_KEY_ID R2_READ_SECRET; do
  $SSH "$REMOTE" "grep -q '^$key=.' '$REMOTE_DIR/.env'" || {
    echo "✖ $key is missing from $REMOTE_DIR/.env (see deploy/README.md)."
    exit 1
  }
done

echo "📋 Preparing deployment manifests…"
# Backend manifest: drop the workspace "shared" dep (synced manually below).
node -e "
const fs=require('fs');
const p=JSON.parse(fs.readFileSync('./backend/package.json','utf8'));
const d={name:p.name,version:p.version,type:p.type,dependencies:{...p.dependencies},
  // npm 12 skips install scripts unless allowed; this one compiles the DB driver.
  allowScripts:{'better-sqlite3':true}};
delete d.dependencies.shared;
process.stdout.write(JSON.stringify(d,null,2));
" > "$TMP/package.json"
# Shared manifest: same exports, but pointing at compiled dist/*.js.
node -e "
const fs=require('fs');
const p=JSON.parse(fs.readFileSync('./shared/package.json','utf8'));
const exp={};
for(const[k,v]of Object.entries(p.exports)) exp[k]=v.replace('/src/','/dist/').replace(/\.ts\$/,'.js');
const d={name:p.name,version:p.version,type:p.type,exports:exp,dependencies:p.dependencies};
process.stdout.write(JSON.stringify(d,null,2));
" > "$TMP/shared-package.json"

echo "🚀 Syncing the app…"
# The root package-lock.json stays home: it's a *workspace* lock and misleads a
# standalone `npm install` into installing nothing useful.
rsync -az -e "$SSH" --timeout=300 "$TMP/package.json" "$REMOTE:$REMOTE_DIR/package.json"
rsync -az -e "$SSH" --delete --timeout=300 backend/dist/ "$REMOTE:$REMOTE_DIR/dist/"
rsync -az -e "$SSH" --delete --timeout=300 backend/frontend-dist/ "$REMOTE:$REMOTE_DIR/frontend-dist/"
rsync -az -e "$SSH" --delete --timeout=300 backend/drizzle/ "$REMOTE:$REMOTE_DIR/drizzle/"

echo "📦 Installing production dependencies on the server…"
$SSH "$REMOTE" "
  set -eu
  cd '$REMOTE_DIR'
  mkdir -p node_modules
  find node_modules -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  npm install --omit=dev --no-package-lock --no-audit --no-fund
  # A missing binary would crash the app on restart, so stop here instead.
  node -e \"new (require('better-sqlite3'))(':memory:')\"
  chmod -R 755 dist frontend-dist
  mkdir -p node_modules/shared/dist
"

# Sync the shared package into node_modules AFTER install (so it survives it).
rsync -az -e "$SSH" --delete --timeout=300 shared/dist/ "$REMOTE:$REMOTE_DIR/node_modules/shared/dist/"
rsync -az -e "$SSH" --timeout=300 "$TMP/shared-package.json" "$REMOTE:$REMOTE_DIR/node_modules/shared/package.json"

# The new code may expect columns the served DB doesn't have yet; boot adds them.
# Before the first photos are published there's no DB to prepare.
echo "🗄️  Preparing the database…"
$SSH "$REMOTE" "cd '$REMOTE_DIR' && if [ -f data/out/db/latest ]; then node dist/boot.js; fi"

# The server watches this file and exits when it changes; the NFSN daemon then
# relaunches it on the new release (see backend/src/index.ts).
echo "🔄 Restarting…"
$SSH "$REMOTE" "touch '$REMOTE_DIR/restart.txt'"

echo "✅ App deployed."
