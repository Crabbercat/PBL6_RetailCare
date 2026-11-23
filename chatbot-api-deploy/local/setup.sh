#!/usr/bin/env bash
# Starts Ollama in Docker, pulls the Gateway's model, then points the Assistant Gateway at it (no API key).
set -euo pipefail
cd "$(dirname "$0")"
HELPER=../../backend/assistant-gateway/scripts/llm-target.mjs
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v node >/dev/null || fail "cần Node.js (node) để ghi cấu hình Gateway"
command -v docker >/dev/null || fail "cần Docker"
MODEL=$(node "$HELPER" model)

docker compose up -d --wait
docker compose exec ollama ollama pull "$MODEL"
PORT=$(docker compose port ollama 11434)   # host side of the mapping in compose.yaml, e.g. 0.0.0.0:11434
PORT=${PORT##*:}

# The Gateway in its own container cannot reach this machine as localhost.
while true; do
  read -rp "Assistant Gateway chạy bằng Docker (compose.yaml của nó)? [y/n] " ANSWER
  case "$ANSWER" in
    y|Y) HOST=host.docker.internal; break ;;
    n|N) HOST=localhost; break ;;
  esac
done
LLM_API_KEY= node "$HELPER" set "http://$HOST:$PORT"
