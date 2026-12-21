#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env.stack
set +a
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_ANON_KEY="$SCANIFY_ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SCANIFY_SERVICE_ROLE_KEY"
export SCANIFY_EDGE_PORT=54335 SCANIFY_EDGE_HOST=127.0.0.1
export DENO_DIR="${DENO_DIR:-$PWD/.deno-cache}"
deno_bin=deno
if ! command -v deno >/dev/null; then deno_bin=node_modules/@deno/linux-x64-glibc/deno; fi
exec "$deno_bin" run --node-modules-dir=none --allow-env --allow-net --no-prompt supabase/functions/scanify/index.ts
