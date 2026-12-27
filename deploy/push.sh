#!/bin/bash
set -euo pipefail

# Publish the gallery's databases and labels (data/out, minus the photos) UP to a
# NearlyFreeSpeech host — the inverse of pull.sh, and the data half of a deploy.
# The photos go to R2 just before this (offline-processing/src/media.ts). Run it
# after processing, WITHOUT re-deploying the app code. It reloads the
# read-only serving DB on the host, then restarts the server on the new release.
#
# The app must already be deployed (deploy.sh) — this runs its dist/boot.js to
# load the served DB from the pushed data/out.
#
# Params (env), reused from the deploy:
#   DEPLOY_SSH_HOST    required — member_site@host (or ssh-config alias)
#   DEPLOY_SSH_KEY     optional — identity file (ssh -i); blank = default/agent
#   DEPLOY_REMOTE_DIR  default /home/protected

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

REMOTE="${DEPLOY_SSH_HOST:?Set DEPLOY_SSH_HOST (member_site@host)}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/home/protected}"
SSH_KEY="${DEPLOY_SSH_KEY:-}"; SSH_KEY="${SSH_KEY/#\~/$HOME}"
KEYOPT=""; [ -n "$SSH_KEY" ] && KEYOPT="-i $SSH_KEY"
RSH="ssh $KEYOPT -o ConnectTimeout=15"
LOCAL_OUT="$ROOT/data/out"
STATUS="@@PG_STATUS@@"

# rsync <from> <to>, showing progress over the whole upload, not file by file.
upload() {
  local todo
  echo "$STATUS working out what to upload"
  # "<files> <bytes>" still to send.
  todo="$(rsync -an -e "$RSH" --timeout=300 --exclude /images --exclude /thumbnails --out-format='%l %n' "$1" "$2" |
    awk '!/\/$/ { n++; b += $1 } END { printf "%d %.0f", n, b }')"
  rsync -azP -e "$RSH" --timeout=300 --exclude /images --exclude /thumbnails "$1" "$2" | tr -u '\r' '\n' |
    awk -v todo="$todo" -v tag="$STATUS" '
      function clock() { srand(); return srand() }
      BEGIN { split(todo, t, " "); files = t[1]; bytes = t[2]; began = clock() }
      $1 ~ /^[0-9]+$/ && $2 ~ /^[0-9]+%$/ {
        got = sent + $1
        if (/xfer#/) { sent = got; done++ }
        now = clock()
        if (now == shown && done < files) next
        shown = now
        if (got > bytes) got = bytes
        line = sprintf("%d%% · %d / %d files · %.2f / %.2f GB", bytes ? 100 * got / bytes : 100, done, files, got / 1e9, bytes / 1e9)
        rate = now - began > 5 ? got / (now - began) : 0
        if (rate > 0) {
          left = (bytes - got) / rate
          line = line sprintf(" · %.1f MB/s · %s left", rate / 1e6, left < 90 ? int(left) "s" : int(left / 60 + 0.5) " min")
        }
        print tag, line
        fflush()
      }'
}

# Nothing to publish if the pipeline hasn't published locally yet.
if [ ! -f "$LOCAL_OUT/db/latest" ]; then
  echo "✖ No processed gallery in $LOCAL_OUT."
  exit 1
fi

echo "🔑 Checking SSH access to $REMOTE …"
if ! ssh $KEYOPT -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new "$REMOTE" true 2>/dev/null; then
  echo "✖ Can't SSH into $REMOTE with a key (same host/key as your deploy)."
  exit 1
fi

# The app has to be there to load the DB — point the user at the app deploy.
if ! ssh $KEYOPT "$REMOTE" "test -f '$REMOTE_DIR/dist/boot.js'"; then
  echo "✖ The app isn't deployed at $REMOTE:$REMOTE_DIR yet."
  echo "  Merge to main to deploy it, then publish photos."
  exit 1
fi

# Never replace newer published work — e.g. from another computer, or a local
# gallery that was started from scratch.
SERVER_GEN="$(ssh $KEYOPT "$REMOTE" "cat '$REMOTE_DIR/data/out/db/fat-generation' 2>/dev/null || echo 0" | tr -d '[:space:]')"
LOCAL_GEN="$(cat "$LOCAL_OUT/db/fat-generation" 2>/dev/null || echo 0)"
if [ "$SERVER_GEN" -gt "$LOCAL_GEN" ]; then
  echo "✖ The site has newer work (version $SERVER_GEN) than this computer (version $LOCAL_GEN) — not publishing over it."
  exit 1
fi

echo "📁 Ensuring remote data dir…"
ssh $KEYOPT "$REMOTE" "mkdir -p '$REMOTE_DIR/data/out'"

# Adds new + updates changed files; never deletes anything on the server.
echo "🖼️  Publishing $LOCAL_OUT → $REMOTE:$REMOTE_DIR/data/out …"
upload "$LOCAL_OUT/" "$REMOTE:$REMOTE_DIR/data/out/"

# The text-embedding model (~33MB) content search embeds each query with. Shipped
# so the host never has to fetch it from HuggingFace on first search.
if [ -d data/models/bge-small-en-v1.5 ]; then
  echo "🧠 Syncing text-embedding model…"
  ssh $KEYOPT "$REMOTE" "mkdir -p '$REMOTE_DIR/data/models'"
  upload data/models/bge-small-en-v1.5/ \
    "$REMOTE:$REMOTE_DIR/data/models/bge-small-en-v1.5/"
fi

echo "$STATUS loading the new database on the site"
ssh $KEYOPT "$REMOTE" "cd '$REMOTE_DIR' && node dist/boot.js"

# Prune stale DB artifacts on the host. publish.ts prunes these locally, but the
# default push is additive (no --delete), so that pruning never propagates and
# the host grows without bound. Runs AFTER boot.js, so the slim snapshot the
# server just loaded is already on disk as data/served.sqlite.
#
# Kept deliberately: db/ingest.sqlite (the fat DB). pull.sh restores a wiped
# machine from it, so the host doubles as its offsite copy — never prune it.
echo "🧹 Pruning stale DB artifacts on the host…"
ssh $KEYOPT "$REMOTE" "
  set -eu
  cd '$REMOTE_DIR/data/out/db' 2>/dev/null || exit 0

  # Old slim snapshots: only the version 'latest' points at is ever served, and
  # any older one is regenerable from the fat DB sitting next to it.
  if [ -f latest ]; then
    keep=\"prod-\$(cat latest | tr -d '\\r\\n').sqlite\"
    for f in prod-*.sqlite; do
      [ -e \"\$f\" ] || continue
      [ \"\$f\" = \"\$keep\" ] || { rm -f \"\$f\" && echo \"   removed \$f\"; }
    done
  fi

  # Fat DB archives: keep the newest BACKUPS_TO_KEEP=5, matching publish.ts.
  # Sort by name, not mtime — the version stamp is ISO-ish so it sorts
  # chronologically, and rsync mtimes are less trustworthy than the filename.
  if [ -d backups ]; then
    ls -1 backups/ingest-*.sqlite 2>/dev/null | sort -r | tail -n +6 |
      while read -r f; do rm -f \"\$f\" && echo \"   removed \$f\"; done
  fi
"

# The server exits when this changes; the NFSN daemon relaunches it.
echo "🔄 Restarting the server…"
ssh $KEYOPT "$REMOTE" "touch '$REMOTE_DIR/restart.txt'"

echo "✅ Published to $REMOTE:$REMOTE_DIR"
