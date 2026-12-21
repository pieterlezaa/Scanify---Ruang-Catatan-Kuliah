#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
chmod 644 infra/bootstrap.sql supabase/templates/*.html
chmod 755 supabase/templates
node scripts/configure-local.js
docker compose --env-file .env.stack -f infra/compose.yaml up -d
bash scripts/migrate.sh
npm run build
