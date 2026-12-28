#!/usr/bin/env bash
# Starts the demo in a GitHub Codespace or a dev container (.devcontainer/devcontainer.json). In a
# Codespace the browser reaches the website at https://<codespace>-5173.<forwarding domain>, which
# the API must accept as an origin and Vite as a host; elsewhere the defaults (localhost) hold.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  export DEMO_FRONTEND_URL="https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  export DEMO_ALLOWED_HOST=".${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
fi

docker compose -f docker-compose.demo.yml up --build --detach
echo "[demo] starting: the website answers on port 5173 once the seed has run (docker compose -f docker-compose.demo.yml logs -f app)"
