#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/gateway.js &
gateway=$!
bash scripts/start-edge.sh &
edge=$!
trap 'kill "$gateway" "$edge" 2>/dev/null || true' EXIT
npm run preview -- --port 3000 --strictPort
