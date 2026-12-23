#!/bin/bash
set -euo pipefail

# Get this computer ready to add photos to the live gallery:
#   pull.sh --check   the server is reachable, has the app, and is writable
#   pull.sh           download whatever is missing from the gallery (data/out),
#                     then verify every photo and thumbnail against the server
#
# Processing adds to the existing gallery and publishing replaces the site's
# database, so the whole gallery (database AND photos) must be here first. An
# interrupted download resumes on the next run.
#
# Params (env):
#   DEPLOY_SSH_HOST    required — member_site@host (or ssh-config alias)
#   DEPLOY_SSH_KEY     optional — identity file (ssh -i); blank = default/agent
#   DEPLOY_REMOTE_DIR  default /home/protected

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

REMOTE="${DEPLOY_SSH_HOST:?Set DEPLOY_SSH_HOST (member_site@host)}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/home/protected}"
SSH_KEY="${DEPLOY_SSH_KEY:-}"; SSH_KEY="${SSH_KEY/#\~/$HOME}"
KEYOPT=""; [ -n "$SSH_KEY" ] && KEYOPT="-i $SSH_KEY"
SSH="ssh $KEYOPT -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new"
LOCAL_OUT="$ROOT/data/out"
SUMMARY="@@PG_SUMMARY@@"
STATUS="@@PG_STATUS@@"

if [ "${1:-}" = "--check" ]; then
  if ! $SSH "$REMOTE" true; then
    echo "✖ Can't connect to $REMOTE — check Settings → Server settings."
    exit 1
  fi
  if ! $SSH "$REMOTE" "test -f '$REMOTE_DIR/dist/boot.js' && mkdir -p '$REMOTE_DIR/data/out' && test -w '$REMOTE_DIR/data/out'"; then
    echo "✖ The app isn't deployed at $REMOTE_DIR (merge to main), or data/out isn't writable."
    exit 1
  fi
  echo "$SUMMARY ready to publish to $REMOTE"
  exit 0
fi

# "none" = nothing published yet. Any SSH failure aborts here (set -e) rather
# than being mistaken for an empty server.
SERVER_GEN="$($SSH "$REMOTE" "if [ -f '$REMOTE_DIR/data/out/db/latest' ]; then cat '$REMOTE_DIR/data/out/db/fat-generation' 2>/dev/null || echo 0; else echo none; fi" | tr -d '[:space:]')"

# The working database appears only once a download has finished (the restore
# step makes it), so a database with photos means the gallery is complete.
LOCAL_GEN="$(cd offline-processing && node -e "
const fs = require('fs');
const db = '$ROOT/data/ingest.sqlite';
if (!fs.existsSync(db)) { console.log('none'); process.exit(); }
const sql = new (require('better-sqlite3'))(db, { readonly: true });
const get = (q) => { try { return sql.prepare(q).get()?.v; } catch { return undefined; } };
const photos = get('SELECT count(*) AS v FROM photos') ?? 0;
console.log(photos ? (get(\"SELECT value AS v FROM meta WHERE key = 'generation'\") ?? 0) : 'none');
")"

if [ "$LOCAL_GEN" != "none" ] && [ "$SERVER_GEN" != "none" ] && [ "$SERVER_GEN" -gt "$LOCAL_GEN" ]; then
  echo "✖ The site has newer work (version $SERVER_GEN) than this computer (version $LOCAL_GEN)."
  echo "  Rename the data/ folder and run again to download the current gallery."
  exit 1
fi

if [ "$SERVER_GEN" = "none" ]; then
  echo "$SUMMARY nothing published yet — starting fresh"
  exit 0
fi

# Every photo and thumbnail, at any depth, as "<size> <path>".
LIST="find images thumbnails -type f -exec stat -f '%z %N' {} + | LC_ALL=C sort"
TMP="$(mktemp -d)"
mkdir -p "$LOCAL_OUT/images" "$LOCAL_OUT/thumbnails"

# Sums file sizes in the given folders: "<files> <bytes>".
TOTALS="-type f -exec stat -f '%z' {} + | awk '{ b += \$1 } END { printf \"%d %.0f\", NR, b }'"

# Live progress while a download runs: watch <files> <bytes> <folder>...
watch() {
  local files="$1" bytes="$2" start="" began now
  shift 2
  began="$(date +%s)"
  while true; do
    now="$(cd "$LOCAL_OUT" && eval "find $* $TOTALS" 2>/dev/null || true)"
    [ -n "$start" ] || start="${now#* }"
    awk -v now="$now" -v files="$files" -v bytes="$bytes" -v start="$start" \
      -v secs="$(($(date +%s) - began))" -v tag="$STATUS" 'BEGIN {
        split(now, n, " ")
        got = n[2] < bytes ? n[2] : bytes
        line = sprintf("%d%% · %d / %d files · %.2f / %.2f GB", bytes ? 100 * got / bytes : 100, n[1] < files ? n[1] : files, files, got / 1e9, bytes / 1e9)
        rate = secs > 5 ? (got - start) / secs : 0
        if (rate > 0) {
          left = (bytes - got) / rate
          line = line sprintf(" · %.1f MB/s · %s left", rate / 1e6, left < 90 ? int(left) "s" : int(left / 60 + 0.5) " min")
        }
        print tag, line
      }'
    sleep 2
  done
}
WATCHER=""
stop_watch() { [ -z "$WATCHER" ] || kill "$WATCHER" 2>/dev/null || true; WATCHER=""; }
trap 'stop_watch; rm -rf "$TMP"' EXIT

echo "$STATUS listing every photo on the site (about 40s)"
$SSH "$REMOTE" "cd '$REMOTE_DIR/data/out' && $LIST" > "$TMP/server"

# Server files that aren't here. A gallery still being downloaded must match the
# server exactly; a finished one may hold newer versions of its own, so there
# only the names (and empty files) count.
missing() {
  (cd "$LOCAL_OUT" && eval "$LIST") > "$TMP/local"
  if [ "$LOCAL_GEN" = "none" ]; then
    LC_ALL=C comm -23 "$TMP/server" "$TMP/local" | cut -d' ' -f2-
  else
    cut -d' ' -f2- "$TMP/server" | LC_ALL=C sort > "$TMP/server-names"
    grep -v '^0 ' "$TMP/local" | cut -d' ' -f2- | LC_ALL=C sort > "$TMP/local-names" || true
    LC_ALL=C comm -23 "$TMP/server-names" "$TMP/local-names"
  fi
}

missing > "$TMP/todo"
COUNT="$(wc -l < "$TMP/todo" | tr -d ' ')"
if [ "$COUNT" -gt 0 ]; then
  watch $(awk '{ b += $1 } END { printf "%d %.0f", NR, b }' "$TMP/server") images thumbnails &
  WATCHER=$!; disown
  rsync -az --ignore-times -e "$SSH" --timeout=300 --files-from="$TMP/todo" "$REMOTE:$REMOTE_DIR/data/out/" "$LOCAL_OUT/"
  stop_watch
fi

# The database comes last, and only when there isn't a working one here.
if [ "$LOCAL_GEN" = "none" ]; then
  mkdir -p "$LOCAL_OUT/db"
  echo "Photos done — downloading the database…"
  watch $($SSH "$REMOTE" "cd '$REMOTE_DIR/data/out' && find db $TOTALS") db &
  WATCHER=$!; disown
  rsync -az -e "$SSH" --timeout=300 --exclude images --exclude thumbnails "$REMOTE:$REMOTE_DIR/data/out/" "$LOCAL_OUT/"
  stop_watch
fi

echo "$STATUS verifying every file"

LEFT="$(missing | wc -l | tr -d ' ')"
if [ "$LEFT" -gt 0 ]; then
  echo "✖ $LEFT files are still missing or incomplete — run again to finish the download."
  exit 1
fi
echo "$SUMMARY all $(wc -l < "$TMP/server" | tr -d ' ') files here ($COUNT downloaded)"
