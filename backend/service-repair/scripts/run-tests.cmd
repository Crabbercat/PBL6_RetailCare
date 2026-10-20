@echo off
rem Start Repair Service in an isolated stack, run mvn verify + Postman API tests, then tear everything down.
rem Uses its own compose project (service-repair-test), a random host port and a temporary PostgreSQL
rem (repair-test-db) instead of the shared one, so it does not touch a stack started by run-service.cmd.
rem Exit code is non-zero when any step fails.
rem Usage: scripts\run-tests.cmd
setlocal

for %%I in ("%~dp0..") do set "SERVICE_DIR=%%~fI"
call "%~dp0lib\load-config.cmd" "%SERVICE_DIR%\config.yml"
rem Point service-repair and repair-verify at repair-test-db instead of the shared database.
set "COMPOSE_PROJECT_NAME=service-repair-test"
set "REPAIR_SERVICE_PORT=0"
set "REPAIR_DB_HOST=repair-test-db"
set "REPAIR_DB_PORT=5432"
set "REPAIR_DB_NAME=%REPAIR_TEST_DB_NAME%"
set "REPAIR_DB_USER=%REPAIR_TEST_DB_USER%"
set "REPAIR_DB_PASSWORD=%REPAIR_TEST_DB_PASSWORD%"

docker info >nul 2>&1
if errorlevel 1 (
    echo [run-tests] Docker is not running. 1>&2
    exit /b 1
)
docker volume create service-repair-maven-repo >nul

set "STARTUP=FAIL"
set "VERIFY=FAIL"
set "API=SKIP"

echo ==^> [1/3] Building and starting repair-test-db + service-repair
call :compose up -d --build --wait repair-test-db service-repair
if errorlevel 1 (
    call :compose logs --tail 100 service-repair
) else (
    set "STARTUP=OK"
)

echo ==^> [2/3] mvn verify
call :compose run --rm -T repair-verify
if not errorlevel 1 set "VERIFY=OK"

if "%STARTUP%"=="OK" (
    echo ==^> [3/3] API tests ^(Postman collection-v1.json via newman^)
    call :compose run --rm -T repair-api-test
    if errorlevel 1 (
        set "API=FAIL"
        echo --- service-repair logs ^(last 50 lines^) ---
        call :compose logs --tail 50 service-repair
    ) else (
        set "API=OK"
    )
) else (
    echo ==^> [3/3] API tests skipped: service did not start
)

echo.
echo ==^> Tearing down test stack
call :compose down -v --remove-orphans >nul 2>&1

echo.
echo ==^> Summary
echo   service startup  %STARTUP%
echo   mvn verify       %VERIFY%
echo   API tests        %API%

if "%STARTUP%%VERIFY%%API%"=="OKOKOK" (exit /b 0) else (exit /b 1)

:compose
docker compose -f "%SERVICE_DIR%\compose.yaml" -f "%SERVICE_DIR%\compose.test.yaml" %*
exit /b
