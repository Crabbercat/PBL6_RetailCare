@echo off
rem Build and start Repair Service in the background on the shared PostgreSQL of infrastructure/docker-compose.yml,
rem using the settings in config.yml.
rem Usage: scripts\run-service.cmd     Stop: docker compose -p service-repair down
setlocal

for %%I in ("%~dp0..") do set "SERVICE_DIR=%%~fI"
call "%~dp0lib\load-config.cmd" "%SERVICE_DIR%\config.yml"
set COMPOSE=docker compose -f "%SERVICE_DIR%\compose.yaml" -f "%SERVICE_DIR%\compose.dev.yaml"

docker info >nul 2>&1
if errorlevel 1 (
    echo [run-service] Docker is not running. 1>&2
    exit /b 1
)
rem Probe the shared PostgreSQL from inside its network; a leftover network alone does not mean it is running.
docker run --rm --network "%REPAIR_SHARED_DB_NETWORK%" postgres:16-alpine pg_isready -q -t 5 -h "%REPAIR_DB_HOST%" -p "%REPAIR_DB_PORT%" >nul 2>&1
if errorlevel 1 (
    echo [run-service] Shared PostgreSQL %REPAIR_DB_HOST%:%REPAIR_DB_PORT% on network '%REPAIR_SHARED_DB_NETWORK%' is not reachable. 1>&2
    echo               Start it with: docker compose -f infrastructure/docker-compose.yml up -d postgres 1>&2
    exit /b 1
)

echo ==^> Building and starting service-repair
%COMPOSE% up -d --build --wait service-repair
if errorlevel 1 (
    echo [run-service] service-repair failed to become healthy. Last logs: 1>&2
    %COMPOSE% logs --tail 100 service-repair
    exit /b 1
)

rem "0.0.0.0:20052" -> keep the part after the last colon.
for /f "usebackq tokens=*" %%L in (`%COMPOSE% port service-repair 8080`) do set "PORT_LINE=%%L"
for %%P in (%PORT_LINE::= %) do set "PORT=%%P"

echo.
echo Repair Service is up: http://localhost:%PORT%/api/repair-service/v1
echo   Health : http://localhost:%PORT%/actuator/health
echo   DB     : %REPAIR_DB_HOST%:%REPAIR_DB_PORT%/%REPAIR_DB_NAME% on network %REPAIR_SHARED_DB_NETWORK% (shared)
echo   Logs   : docker compose -p service-repair logs -f service-repair
echo   Stop   : docker compose -p service-repair down
exit /b 0
