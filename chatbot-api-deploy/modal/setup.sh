#!/usr/bin/env bash
# Deploys Ollama to Modal with a fresh API key, then points the Assistant Gateway at it.
set -euo pipefail
cd "$(dirname "$0")"
HELPER=../../backend/assistant-gateway/scripts/llm-target.mjs
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v node >/dev/null || fail "cần Node.js (node) để ghi cấu hình Gateway"
command -v modal >/dev/null || fail "cần Modal CLI: pip install modal, rồi modal setup"

LLM_MODEL=$(node "$HELPER" model)
LLM_API_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
export LLM_MODEL LLM_API_KEY

echo "Model: $LLM_MODEL. Tạo khoá mới trong secret repair-assistant-llm-key rồi deploy (lần đầu mất vài phút)."
modal secret create repair-assistant-llm-key LLM_API_KEY="$LLM_API_KEY" --force >/dev/null
modal deploy app.py

echo
echo "Dán URL ...modal.run in ở trên (lần kiểm tra đầu phải chờ container khởi động, có thể tới vài phút)."
while true; do
  read -rp "URL: " URL
  node "$HELPER" check "$URL" && break
done
node "$HELPER" set "$URL"
