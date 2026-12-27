#!/usr/bin/env bash
# Points the Assistant Gateway at a chat model API that is already running (Ollama API: /api/tags, /api/chat), however
# it was deployed. Asks for the model, URL and key, tests them, and only then writes llm-api/config.json (llmApiFile of
# config.json). A running Gateway uses the new values from its next request; on a failed test nothing is written.
set -euo pipefail
cd "$(dirname "$0")"
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v node >/dev/null || fail "cần Node.js (node)"
read -rp "Tên model: " MODEL
echo "Model chạy trên chính máy này (localhost) và Gateway chạy bằng Docker: nhập http://host.docker.internal:<cổng>"
read -rp "API URL: " URL
read -rsp "API key (bỏ trống nếu API không cần khoá): " LLM_API_KEY
echo
export LLM_API_KEY

node llm-target.mjs check "$URL" "$MODEL" \
  || fail "Chưa ghi gì. Kiểm tra API server đang chạy và thông tin vừa nhập, rồi chạy lại script."
node llm-target.mjs set "$URL" "$MODEL"
