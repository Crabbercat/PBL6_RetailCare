#!/usr/bin/env bash
# Opens the Colab notebook (Ollama on a free T4 + Cloudflare tunnel), then points the Assistant Gateway at the URL and
# key it prints. The URL changes on every notebook run: run this script again each time.
set -euo pipefail
cd "$(dirname "$0")"
HELPER=../../backend/assistant-gateway/scripts/llm-target.mjs
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }

command -v node >/dev/null || fail "cần Node.js (node) để ghi cấu hình Gateway"
NOTEBOOK_URL="${NOTEBOOK_URL:-$(node -p "require('./config.json').notebookUrl ?? ''")}"
[ -n "$NOTEBOOK_URL" ] || fail 'colab/config.json: thiếu "notebookUrl"'
MODEL=$(node "$HELPER" model)

if command -v open >/dev/null; then open "$NOTEBOOK_URL"
elif command -v xdg-open >/dev/null; then xdg-open "$NOTEBOOK_URL" >/dev/null 2>&1
fi
cat <<EOF
Mở notebook (nếu trình duyệt chưa tự mở): $NOTEBOOK_URL
  1. Runtime → Change runtime type → T4 GPU.
  2. Ô 1: đặt MODEL = $MODEL (đúng model của Gateway).
  3. Runtime → Run all. Đợi ô 2 in "API ready" kèm Base URL và API key.
  4. Giữ tab mở và ô 3 đang chạy; dừng ô 3 là tắt API.

EOF
while true; do
  read -rp "Base URL: " URL
  read -rsp "API key: " LLM_API_KEY
  echo
  export LLM_API_KEY
  node "$HELPER" check "$URL" && break
done
node "$HELPER" set "$URL"
