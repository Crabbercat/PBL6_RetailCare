#!/usr/bin/env bash
# Deploys Ollama to Modal with a fresh API key (stored in the Modal secret), then prints the model, URL and key to
# connect a client with. The key is printed only here: running this again replaces it.
set -euo pipefail
cd "$(dirname "$0")"
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v modal >/dev/null || fail "cần Modal CLI: pip install modal, rồi modal setup"
command -v python3 >/dev/null || fail "cần Python 3"

LLM_API_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
echo "Tạo khoá mới trong secret repair-assistant-llm-key rồi deploy (lần đầu mất vài phút)."
modal secret create repair-assistant-llm-key LLM_API_KEY="$LLM_API_KEY" --force >/dev/null
modal deploy app.py   # checks config.json first and stops with a red box if it is wrong
MODEL=${MODEL:-$(python3 -c 'import json; print(json.load(open("config.json"))["model"])')}

cat <<EOF

Đã deploy. Ghi lại ba thông tin dưới đây; khoá chỉ in lần này, chạy lại script là có khoá mới.
  Model:   $MODEL
  API URL: dòng https://…-web.modal.run in ở trên
  API key: $LLM_API_KEY
Lần gọi đầu phải chờ container khởi động, có thể vài phút.
EOF
