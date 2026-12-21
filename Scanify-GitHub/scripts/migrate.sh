#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(docker compose --env-file .env.stack -f infra/compose.yaml)
sql() { "${compose[@]}" exec -T db psql -X -U postgres -v ON_ERROR_STOP=1 "$@"; }
for attempt in {1..60}; do
  (set -a; source .env.stack; set +a; curl -fsS -H "Authorization: Bearer $SCANIFY_ANON_KEY" http://127.0.0.1:54333/api/tenants/realtime-dev/health >/dev/null) 2>/dev/null || true
  if [[ $(sql -Atc "select to_regclass('auth.users') is not null and to_regclass('storage.objects') is not null and to_regclass('realtime.messages') is not null and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null" 2>/dev/null || true) == t ]]; then
    break
  fi
  if [[ $attempt == 60 ]]; then
    echo 'Skema Auth, Storage, atau Realtime belum siap.' >&2
    exit 1
  fi
  sleep 2
done
sql -c 'create schema if not exists scanify_meta; create table if not exists scanify_meta.migrations(version text primary key, applied_at timestamptz default now());' >/dev/null
for file in supabase/migrations/*.sql; do
  version=$(basename "$file" .sql)
  if [[ $(sql -Atc "select 1 from scanify_meta.migrations where version='$version'") == 1 ]]; then continue; fi
  {
    cat "$file"
    printf "\ninsert into scanify_meta.migrations(version) values ('%s');\n" "$version"
  } | sql -q -1
  printf 'Migrasi diterapkan %s\n' "$version"
done
"${compose[@]}" exec -T db psql -X -U postgres -c "notify pgrst, 'reload schema';" >/dev/null
