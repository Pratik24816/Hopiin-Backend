#!/usr/bin/env bash
# Local backend setup: install deps, ensure Postgres DB exists, migrate, seed.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

START_DEV=false
SKIP_SEED=false

usage() {
  cat <<'EOF'
Usage: ./scripts/setup-local.sh [options]

Options:
  --start       Start the dev server after setup (npm run start:dev)
  --skip-seed   Run migrations only; skip demo seed data
  -h, --help    Show this help

Steps performed:
  1. Ensure .env exists (copy from .env.example if missing)
  2. Check PostgreSQL is reachable
  3. Create the database if it does not exist
  4. npm install
  5. npm run migration:run
  6. npm run seed (unless --skip-seed)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --start) START_DEV=true; shift ;;
    --skip-seed) SKIP_SEED=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

read_env() {
  local key="$1"
  local default="${2:-}"
  if [[ ! -f .env ]]; then
    echo "$default"
    return
  fi
  local line
  line="$(grep -E "^${key}=" .env | tail -n 1 || true)"
  if [[ -z "$line" ]]; then
    echo "$default"
    return
  fi
  local value="${line#*=}"
  value="${value%$'\r'}"
  if [[ "$value" =~ ^\".*\"$ ]]; then
    value="${value:1:${#value}-2}"
  elif [[ "$value" =~ ^\'.*\'$ ]]; then
    value="${value:1:${#value}-2}"
  fi
  echo "$value"
}

echo "==> Hopiin backend local setup"
echo "    Directory: $ROOT_DIR"
echo ""

if [[ ! -f .env ]]; then
  if [[ -f .env.example ]]; then
    echo "==> Creating .env from .env.example"
    cp .env.example .env
    echo "    Edit .env if your Postgres credentials differ from the defaults."
  else
    echo "ERROR: .env not found and no .env.example to copy." >&2
    exit 1
  fi
fi

DB_HOST="$(read_env DB_HOST localhost)"
DB_PORT="$(read_env DB_PORT 5432)"
DB_USERNAME="$(read_env DB_USERNAME postgres)"
DB_PASSWORD="$(read_env DB_PASSWORD postgres)"
DB_DATABASE="$(read_env DB_DATABASE incircle_db)"

export PGPASSWORD="$DB_PASSWORD"

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql not found. Install PostgreSQL client tools first." >&2
  echo "       Ubuntu/Debian: sudo apt install postgresql-client" >&2
  exit 1
fi

echo "==> Checking PostgreSQL at ${DB_HOST}:${DB_PORT}"
if ! psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USERNAME" -d postgres -c '\q' 2>/dev/null; then
  echo "ERROR: Cannot connect to PostgreSQL." >&2
  echo "       Check DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD in .env" >&2
  echo "       Ensure PostgreSQL is running: sudo systemctl start postgresql" >&2
  exit 1
fi

echo "==> Ensuring database \"${DB_DATABASE}\" exists"
DB_EXISTS="$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USERNAME" -d postgres -tAc \
  "SELECT 1 FROM pg_database WHERE datname = '${DB_DATABASE}'" || true)"
if [[ "$DB_EXISTS" != "1" ]]; then
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USERNAME" -d postgres -c \
    "CREATE DATABASE \"${DB_DATABASE}\";"
  echo "    Created database \"${DB_DATABASE}\""
else
  echo "    Database already exists"
fi

echo ""
echo "==> Installing npm dependencies"
npm install

echo ""
echo "==> Running migrations"
npm run migration:run

if [[ "$SKIP_SEED" == false ]]; then
  echo ""
  echo "==> Seeding demo data"
  npm run seed
fi

echo ""
echo "==> Setup complete"
echo "    API will run at http://localhost:$(read_env PORT 3000)"
echo "    Dev login: ENABLE_DEV_AUTH must be true in .env"
echo "    Demo users: you@incircle.app, priya@incircle.app, dev@incircle.app, new@incircle.app"
echo "    Demo password (email login): DemoPass123"
echo ""
echo "    Start the server: npm run start:dev"

if [[ "$START_DEV" == true ]]; then
  echo ""
  echo "==> Starting dev server"
  npm run start:dev
fi
