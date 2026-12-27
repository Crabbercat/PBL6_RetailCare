@echo off
rem Starts Ollama in Docker on this machine and pulls the model of config.json (env MODEL overrides it), then prints
rem the model, URL and key to connect a client with. This API has no key.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
for /f %%e in ('echo prompt $E ^| cmd') do set "ESC=%%e"

where docker >nul 2>nul || (call :fail "cần Docker" & exit /b 1)
if not defined MODEL for /f "usebackq delims=" %%m in (`powershell -NoProfile -Command "(Get-Content -Raw config.json | ConvertFrom-Json).model"`) do set "MODEL=%%m"
if not defined MODEL (call :fail "config.json: thiếu model" & exit /b 1)

docker compose up -d --wait || exit /b 1
docker compose exec ollama ollama pull "%MODEL%" || exit /b 1
rem Host side of the mapping in compose.yaml, e.g. 0.0.0.0:11434
set "PORT="
for /f "tokens=2 delims=:" %%p in ('docker compose port ollama 11434') do set "PORT=%%p"
if not defined PORT (call :fail "không đọc được cổng của Ollama (docker compose port)" & exit /b 1)

echo.
echo Ollama đang chạy trong Docker.
echo   Model:   %MODEL%
echo   API URL: http://localhost:%PORT%   (từ một container khác trên máy này: http://host.docker.internal:%PORT%)
echo   API key: không có
exit /b 0

:fail
echo %ESC%[1;31m✖ %~1%ESC%[0m 1>&2
exit /b 1
