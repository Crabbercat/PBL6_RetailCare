@echo off
rem Points the Assistant Gateway at a chat model API that is already running (Ollama API: /api/tags, /api/chat),
rem however it was deployed. Asks for the model, URL and key, tests them, and only then writes llm-api\config.json
rem (llmApiFile of config.json). A running Gateway uses the new values from its next request; on a failed test nothing
rem is written.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where node >nul 2>nul || (call :fail "cần Node.js (node)" & exit /b 1)
set "MODEL="
set "URL="
set "LLM_API_KEY="
set /p "MODEL=Tên model: "
echo Model chạy trên chính máy này (localhost) và Gateway chạy bằng Docker: nhập http://host.docker.internal:^<cổng^>
set /p "URL=API URL: "
set /p "LLM_API_KEY=API key (bỏ trống nếu API không cần khoá): "

node llm-target.mjs check "%URL%" "%MODEL%" || (call :fail "Chưa ghi gì. Kiểm tra API server đang chạy và thông tin vừa nhập, rồi chạy lại script." & exit /b 1)
node llm-target.mjs set "%URL%" "%MODEL%" || exit /b 1
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
