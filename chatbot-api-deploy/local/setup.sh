#!/usr/bin/env bash
# Starts Ollama in Docker on this machine and pulls the model of config.json (env MODEL overrides it), then prints the
# model, URL and key to connect a client with. This API has no key.
set -euo pipefail
cd "$(dirname "$0")"
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v docker >/dev/null || fail "cần Docker"
MODEL="${MODEL:-$(sed -n 's/^[[:space:]]*"model"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' config.json)}"
[ -n "$MODEL" ] || fail 'config.json: thiếu "model"'

docker compose up -d --wait
docker compose exec ollama ollama pull "$MODEL"
PORT=$(docker compose port ollama 11434)   # host side of the mapping in compose.yaml, e.g. 0.0.0.0:11434
PORT=${PORT##*:}

cat <<EOF

Ollama đang chạy trong Docker.
  Model:   $MODEL
  API URL: http://localhost:$PORT   (từ một container khác trên máy này: http://host.docker.internal:$PORT)
  API key: không có
EOF
