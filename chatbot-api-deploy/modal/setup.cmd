@echo off
rem Deploys Ollama to Modal with a fresh API key, then points the Assistant Gateway at it.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "HELPER=..\..\backend\assistant-gateway\scripts\llm-target.mjs"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where node >nul 2>nul || (call :fail "cần Node.js (node) để ghi cấu hình Gateway" & exit /b 1)
where modal >nul 2>nul || (call :fail "cần Modal CLI: pip install modal, rồi modal setup" & exit /b 1)

set "LLM_MODEL="
for /f "usebackq delims=" %%m in (`node "%HELPER%" model`) do set "LLM_MODEL=%%m"
if not defined LLM_MODEL exit /b 1
for /f "usebackq delims=" %%k in (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) do set "LLM_API_KEY=%%k"

echo Model: %LLM_MODEL%. Tạo khoá mới trong secret repair-assistant-llm-key rồi deploy (lần đầu mất vài phút).
modal secret create repair-assistant-llm-key LLM_API_KEY=%LLM_API_KEY% --force >nul || exit /b 1
modal deploy app.py || exit /b 1

echo.
echo Dán URL ...modal.run in ở trên (lần kiểm tra đầu phải chờ container khởi động, có thể tới vài phút).
:ask
set "URL="
set /p "URL=URL: "
node "%HELPER%" check "%URL%" || goto ask
node "%HELPER%" set "%URL%" || exit /b 1
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
