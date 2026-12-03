#!/usr/bin/env bash
# Prompts for the Supabase database password (hidden), URL-encodes it,
# and writes SUPABASE_DB_URL into .env. The password is never echoed.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="hofkamcnscdlbboayusm"
POOLER_HOST="aws-0-us-east-2.pooler.supabase.com"

read -r -s -p "Supabase database password (paste exactly as-is, no brackets): " PW
echo
[ -n "$PW" ] || { echo "No password entered."; exit 1; }

ENCODED=$(PW="$PW" node -e 'process.stdout.write(encodeURIComponent(process.env.PW))')
URL="postgresql://postgres.${PROJECT_REF}:${ENCODED}@${POOLER_HOST}:5432/postgres"

touch .env
grep -v '^SUPABASE_DB_URL=' .env > .env.tmp || true
echo "SUPABASE_DB_URL=${URL}" >> .env.tmp
mv .env.tmp .env
chmod 600 .env
echo "Saved to .env. Testing connection..."
set -a; . ./.env; set +a
if npx supabase migration list --db-url "$SUPABASE_DB_URL" >/dev/null 2>&1; then
  echo "✅ Connected to Supabase."
else
  echo "❌ Could not connect. Check the password (or reset it in Supabase → Connect → Direct → Reset database password) and run this again."
  exit 1
fi
