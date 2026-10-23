# Stop and remove the mock started by run-mock.ps1, including its bundled-spec volume. Needs no config.yml.
# Usage: .\scripts\stop-mock.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host '[stop-mock] Docker is not running.' -ForegroundColor Red
    exit 1
}

Write-Host '==> Stopping service-repair-mock'
docker compose -p service-repair-mock down -v --remove-orphans | Out-Host
exit $LASTEXITCODE
