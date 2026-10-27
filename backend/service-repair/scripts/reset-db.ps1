# Drop the Repair Service tables and its Flyway history from the shared PostgreSQL of infrastructure/docker-compose.yml,
# so that the next start of service-repair recreates the schema from the migrations. Tables of other services in the
# same database are not touched. Stops service-repair first; postgres must be running.
# Usage: .\scripts\reset-db.ps1 [-Yes]
param([switch]$Yes)

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir '..\..\infrastructure\docker-compose.yml'))
$dbName = if ($env:REPAIR_DB_NAME) { $env:REPAIR_DB_NAME } else { 'retailcare' }
$dbUser = if ($env:REPAIR_DB_USER) { $env:REPAIR_DB_USER } else { 'retailcare' }
$tables = 'repair_history, repair_records, service_request_items, service_requests, repair_service_idempotency_keys, repair_service_flyway_history'

$running = docker @composeArgs ps -q --status running postgres 2> $null
if (-not $running) {
    Write-Host '[reset-db] postgres of infrastructure/docker-compose.yml is not running.' -ForegroundColor Red
    Write-Host '[reset-db] Start it with: docker compose -f infrastructure/docker-compose.yml up -d postgres' -ForegroundColor Red
    exit 1
}

if (-not $Yes) {
    Write-Host "Tables to drop from database '$dbName': $tables"
    $answer = Read-Host 'All Repair Service data will be lost. Continue? [y/N]'
    if ($answer -notin @('y', 'Y', 'yes')) {
        Write-Host 'Aborted.'
        exit 1
    }
}

Write-Host '==> Stopping service-repair'
docker @composeArgs stop service-repair *> $null

Write-Host '==> Dropping the Repair Service tables'
docker @composeArgs exec -T postgres psql -v ON_ERROR_STOP=1 -U $dbUser -d $dbName -c "DROP TABLE IF EXISTS $tables"
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host 'Done. Start the service again to recreate the schema:'
Write-Host '  docker compose -f infrastructure/docker-compose.yml up -d service-repair'
