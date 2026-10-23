# Stop and remove the stack started by run-service.ps1. Keeps the shared PostgreSQL of infrastructure.
# Needs no config.yml.
# Usage: .\scripts\stop-service.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host '[stop-service] Docker is not running.' -ForegroundColor Red
    exit 1
}

Write-Host '==> Stopping service-repair'
docker compose -p service-repair down --remove-orphans | Out-Host
exit $LASTEXITCODE
