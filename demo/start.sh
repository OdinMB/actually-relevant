#!/usr/bin/env bash
# The demo's entry point (docker-compose.demo.yml, docs/run-your-own.md "Try it in five minutes"):
# migrates the database DATABASE_URL names, fills it with the synthetic data set on the first start
# (made-up stories, newsletters, podcast episodes and an admin login; no paid API call), then runs the
# API and the website side by side until either stops. It also runs outside Docker, from the repository root,
# against any local database whose name ends in _synthetic (the synthetic seeder's guard).
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must name a local database whose name ends in _synthetic}"
export SYNTHETIC_DATABASE_URL="$DATABASE_URL"
# The seeder's name rule, checked before db:prepare migrates anything (the seeder also checks the host)
case "${DATABASE_URL%%\?*}" in
  *_synthetic) ;;
  *) echo "[demo] refused: DATABASE_URL must name a database whose name ends in _synthetic" >&2; exit 1 ;;
esac
# Forced, not defaulted: under development the podcast makes dry runs and nothing assumes production
export NODE_ENV=development
export FRONTEND_URL="${FRONTEND_URL:-http://localhost:5173}"
export SITE_URL="${SITE_URL:-$FRONTEND_URL}"

# Throwaway secrets, new on every start: they guard nothing but this demo's logins and forms
random_hex() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
export JWT_SECRET="${JWT_SECRET:-$(random_hex)}"
export FEEDBACK_IP_HASH_SECRET="${FEEDBACK_IP_HASH_SECRET:-$(random_hex)}"

# No real account is used. The server also loads server/.env when one exists (outside Docker), so every
# outside service's credential, address and switch is replaced with a placeholder its service refuses
# or an address where nothing listens, exactly as the run line in .context/database-migrations.md
# ("Run Locally with Synthetic Data") does: a credential added to env.example belongs on both, and
# server/src/demo.test.ts fails until it is. OpenAI refuses this key, so anything that needs a model
# fails or falls back, and nothing posts, sends or signs anyone up.
export OPENAI_API_KEY=sk-none OPENAI_BASE_URL=https://api.openai.com/v1 OPENAI_API_BASE=https://api.openai.com/v1 \
  OPENAI_EMBEDDINGS_BASE_URL=https://api.openai.com/v1 OPENAI_EMBEDDINGS_API_KEY=sk-none DIFFBOT_TOKEN=none PIPFEED_API_KEY=none \
  PLUNK_SECRET_KEY=none PLUNK_PUBLIC_KEY=none PLUNK_FROM_EMAIL=none@example.org PLUNK_TEST_SEGMENT_ID=none SUBSCRIPTIONS_ENABLED=false \
  BLUESKY_AUTO_POST_ENABLED=false BLUESKY_SERVICE_URL=http://localhost:9 BLUESKY_HANDLE=none.invalid BLUESKY_APP_PASSWORD=none \
  MASTODON_AUTO_POST_ENABLED=false MASTODON_URL=http://localhost:9 MASTODON_TOKEN=none \
  ELEVENLABS_API_KEY=none BUNNY_STORAGE_ZONE=none BUNNY_STORAGE_PASSWORD=none TAVILY_API_KEY=none WEBHOOK_URL=http://localhost:9 \
  NTFY_URL=http://localhost:9 NTFY_TOPIC=none NTFY_TOKEN=none SIMPLE_ANALYTICS_EVENTS_ENABLED=false INDEXNOW_ENABLED=false TURNSTILE_SECRET_KEY= PUBLIC_API_KEY=
export FORM_TOKEN_SECRET="$(random_hex)"

npm run db:prepare --prefix server
# Seeded on the first start only: a restart (a Codespace's, or `docker compose up` again) keeps what
# a visitor did, a kit seeded over the set included. DEMO_RESET=1 replaces everything with the set.
if [ "${DEMO_RESET:-}" = 1 ]; then
  npm run db:seed:synthetic --prefix server -- --reset
else
  npm run db:seed:synthetic --prefix server -- --if-empty
fi

# Stop both servers on exit and on Docker's stop signal
trap 'trap - EXIT TERM INT; kill 0' EXIT
trap 'exit 143' TERM INT
SKIP_DB_PREPARE=1 npm run dev --prefix server &
# The website proxies /api to the API on port 3001 (client/vite.config.ts), so the browser needs one port only.
# This machine only, unless DEMO_HOST says otherwise (the container sets 0.0.0.0, published on 127.0.0.1):
# the admin's demo password is public. The index.html leaves out the analytics script (vite.config.ts).
SIMPLE_ANALYTICS_SCRIPT=off VITE_API_URL='' npm run dev --prefix client -- --host "${DEMO_HOST:-127.0.0.1}" --port 5173 --strictPort &

echo "[demo] website: ${FRONTEND_URL}   admin: ${FRONTEND_URL}/admin   login: admin@example.org / synthetic-admin"
wait -n
