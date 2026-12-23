#!/bin/bash
set -euo pipefail

# Build everything deploy.sh ships: the web UI (backend/frontend-dist) and the
# compiled backend + shared packages. CI runs this on every PR and on main.

cd "$(dirname "$0")/.."

echo "🎨 Building the web UI…"
# NODE_PATH so the root-hoisted @expo/metro-config can resolve `expo` if npm
# keeps it in frontend/node_modules — otherwise the export dies with
# "Cannot find module 'expo/package.json'".
( cd frontend && NODE_PATH="$PWD/node_modules" EXPO_PUBLIC_API_BASE_URL="" \
    npx expo export --platform web --output-dir dist )
rm -rf backend/frontend-dist
cp -R frontend/dist backend/frontend-dist

echo "🖥️  Building backend + shared…"
npm run build -w backend   # tsc -b: compiles shared/dist too
