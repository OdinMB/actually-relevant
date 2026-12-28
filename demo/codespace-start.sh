#!/usr/bin/env bash
# Starts the demo in a GitHub Codespace or a dev container (.devcontainer/demo/devcontainer.json). In a
# Codespace the browser reaches the website at https://<codespace>-5173.<forwarding domain>, which
# the API must accept as an origin and Vite as a host; elsewhere the defaults (localhost) hold.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  export DEMO_FRONTEND_URL="https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  export DEMO_ALLOWED_HOST=".${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
fi
site="${DEMO_FRONTEND_URL:-http://localhost:5173}"

# The docker-in-docker feature starts its daemon alongside this command: wait for it (two minutes at most)
for _ in $(seq 1 60); do
  docker info >/dev/null 2>&1 && break
  sleep 2
done
docker info >/dev/null 2>&1 || { echo "[demo] the Docker daemon did not start; run: bash demo/codespace-start.sh" >&2; exit 1; }

docker compose -f docker-compose.demo.yml up --build --detach
echo "[demo] building and seeding: the website answers on port 5173 in a few minutes (docker compose -f docker-compose.demo.yml logs -f app)"

# Say where it is once Vite answers (fifteen minutes at most: the first build installs both packages)
for _ in $(seq 1 180); do
  if curl -fsS -o /dev/null http://localhost:5173/; then
    echo "[demo] ready: ${site}   admin: ${site}/admin   login: admin@example.org / synthetic-admin"
    exit 0
  fi
  sleep 5
done
echo "[demo] the website has not answered yet; see docker compose -f docker-compose.demo.yml logs app" >&2
