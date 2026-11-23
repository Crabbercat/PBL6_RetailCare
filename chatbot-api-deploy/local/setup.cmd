@echo off
rem Starts Ollama in Docker, pulls the Gateway's model, then points the Assistant Gateway at it (no API key).
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "HELPER=..\..\backend\assistant-gateway\scripts\llm-target.mjs"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where node >nul 2>nul || (call :fail "cần Node.js (node) để ghi cấu hình Gateway" & exit /b 1)
where docker >nul 2>nul || (call :fail "cần Docker" & exit /b 1)
set "MODEL="
for /f "usebackq delims=" %%m in (`node "%HELPER%" model`) do set "MODEL=%%m"
if not defined MODEL exit /b 1

docker compose up -d --wait || exit /b 1
docker compose exec ollama ollama pull "%MODEL%" || exit /b 1
rem Host side of the mapping in compose.yaml, e.g. 0.0.0.0:11434
set "PORT="
for /f "tokens=2 delims=:" %%p in ('docker compose port ollama 11434') do set "PORT=%%p"
if not defined PORT (call :fail "không đọc được cổng của Ollama (docker compose port)" & exit /b 1)

rem The Gateway in its own container cannot reach this machine as localhost.
choice /c yn /m "Assistant Gateway chạy bằng Docker (compose.yaml của nó)?"
if errorlevel 2 (set "HOST=localhost") else (set "HOST=host.docker.internal")
set "LLM_API_KEY="
node "%HELPER%" set "http://%HOST%:%PORT%" || exit /b 1
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
