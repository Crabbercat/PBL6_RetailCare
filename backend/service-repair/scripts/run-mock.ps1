# Start a Microcks mock of Repair Service in the background, built from the examples in openapi-v1.yaml.
# Needs no database and no Java build; runs next to run-service.ps1 (own compose project and port).
# Run it again after editing the spec to reload the mock.
# Usage: .\scripts\run-mock.ps1        Stop: .\scripts\stop-mock.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir 'compose.mock.yaml'))
. (Join-Path $PSScriptRoot 'lib\load-config.ps1')

function Start-RepairMock {
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[run-mock] Docker is not running.' -ForegroundColor Red
        return 1
    }

    Write-Host '==> Starting Microcks (repair-mock)'
    docker @composeArgs up -d --wait repair-mock | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[run-mock] repair-mock failed to become healthy. Last logs:' -ForegroundColor Red
        docker @composeArgs logs --tail 100 repair-mock | Out-Host
        return 1
    }

    Write-Host '==> Bundling openapi-v1.yaml'
    docker @composeArgs run --rm -T repair-mock-bundle | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[run-mock] Bundling openapi-v1.yaml failed.' -ForegroundColor Red
        return 1
    }

    Write-Host '==> Importing into Microcks'
    $service = (docker @composeArgs run --rm -T repair-mock-import) -join ''
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[run-mock] Import failed: $service" -ForegroundColor Red
        return 1
    }

    # "Repair Service API:1.0.0" -> /rest/Repair+Service+API/1.0.0
    $sep = $service.LastIndexOf(':')
    $base = "http://localhost:$($env:REPAIR_MOCK_PORT)/rest/$($service.Substring(0, $sep).Replace(' ', '+'))/$($service.Substring($sep + 1))"
    Write-Host ''
    Write-Host "Repair Service mock is up: $base"
    Write-Host "  Try    : curl $base/repair-records/9001"
    Write-Host '  Errors : ids ending in the HTTP status (9404, 1404, 9409, ...); see x-microcks-operation in openapi-v1.yaml'
    Write-Host "  UI     : http://localhost:$($env:REPAIR_MOCK_PORT)"
    Write-Host '  Stop   : .\scripts\stop-mock.ps1'
    return 0
}

$savedEnv = @{}
try {
    Import-RepairConfig -Path (Join-Path $serviceDir 'config.yml') -Saved $savedEnv
    $exitCode = Start-RepairMock
}
finally {
    Restore-RepairEnv -Saved $savedEnv
}
exit $exitCode
