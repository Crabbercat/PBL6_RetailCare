@echo off
rem Opens the Colab notebook (Ollama on a free T4 + Cloudflare tunnel), then points the Assistant Gateway at the URL
rem and key it prints. The URL changes on every notebook run: run this script again each time.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "HELPER=..\..\backend\assistant-gateway\scripts\llm-target.mjs"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where node >nul 2>nul || (call :fail "cần Node.js (node) để ghi cấu hình Gateway" & exit /b 1)
if not defined NOTEBOOK_URL for /f "usebackq delims=" %%u in (`node -p "require('./config.json').notebookUrl ?? ''"`) do set "NOTEBOOK_URL=%%u"
if not defined NOTEBOOK_URL (call :fail "colab\config.json: thiếu notebookUrl" & exit /b 1)
set "MODEL="
for /f "usebackq delims=" %%m in (`node "%HELPER%" model`) do set "MODEL=%%m"
if not defined MODEL exit /b 1

start "" "%NOTEBOOK_URL%"
echo Mở notebook (nếu trình duyệt chưa tự mở): %NOTEBOOK_URL%
echo   1. Runtime → Change runtime type → T4 GPU.
echo   2. Ô 1: đặt MODEL = %MODEL% (đúng model của Gateway).
echo   3. Runtime → Run all. Đợi ô 2 in "API ready" kèm Base URL và API key.
echo   4. Giữ tab mở và ô 3 đang chạy; dừng ô 3 là tắt API.
echo.

:ask
set "URL="
set "LLM_API_KEY="
set /p "URL=Base URL: "
set /p "LLM_API_KEY=API key: "
node "%HELPER%" check "%URL%" || goto ask
node "%HELPER%" set "%URL%" || exit /b 1
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
