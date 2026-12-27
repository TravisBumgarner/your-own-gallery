#!/bin/bash
set -euo pipefail

# Set up the Cloudflare R2 bucket the photos and videos live in. Safe to run
# again. Sign in first: npx wrangler login
#
# The bucket stays private: the site hands out temporary links to signed-in
# visitors.

BUCKET="${R2_BUCKET:-photo-gallery}"

if npx --yes wrangler r2 bucket info "$BUCKET" >/dev/null 2>&1; then
  echo "✔ Bucket $BUCKET already exists"
else
  npx --yes wrangler r2 bucket create "$BUCKET"
fi

# Lets the site's Download button read a file. The links are what's private.
CORS="$(mktemp)"
trap 'rm -f "$CORS"' EXIT
echo '{"rules":[{"allowed":{"origins":["*"],"methods":["GET"]},"maxAgeSeconds":86400}]}' > "$CORS"
npx --yes wrangler r2 bucket cors set "$BUCKET" --file "$CORS" --force

npx --yes wrangler r2 bucket dev-url get "$BUCKET"
