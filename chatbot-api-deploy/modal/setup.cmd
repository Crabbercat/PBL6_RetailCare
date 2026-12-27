@echo off
rem Deploys Ollama to Modal with a fresh API key (stored in the Modal secret), then prints the model, URL and key to
rem connect a client with. The key is printed only here: running this again replaces it.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where modal >nul 2>nul || (call :fail "cần Modal CLI: pip install modal, rồi modal setup" & exit /b 1)
where python >nul 2>nul || (call :fail "cần Python 3" & exit /b 1)

for /f "usebackq delims=" %%k in (`python -c "import secrets; print(secrets.token_hex(32))"`) do set "LLM_API_KEY=%%k"
echo Tạo khoá mới trong secret repair-assistant-llm-key rồi deploy (lần đầu mất vài phút).
modal secret create repair-assistant-llm-key LLM_API_KEY=%LLM_API_KEY% --force >nul || exit /b 1
rem modal deploy checks config.json first and stops with a red box if it is wrong.
modal deploy app.py || exit /b 1
if not defined MODEL for /f "usebackq delims=" %%m in (`python -c "import json; print(json.load(open('config.json'))['model'])"`) do set "MODEL=%%m"

echo.
echo Đã deploy. Ghi lại ba thông tin dưới đây; khoá chỉ in lần này, chạy lại script là có khoá mới.
echo   Model:   %MODEL%
echo   API URL: dòng https://…-web.modal.run in ở trên
echo   API key: %LLM_API_KEY%
echo Lần gọi đầu phải chờ container khởi động, có thể vài phút.
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
