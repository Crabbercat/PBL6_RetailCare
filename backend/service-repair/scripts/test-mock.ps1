# Check that the mock started by run-mock.ps1 answers: runs the happy paths of
# src/test/resources/postman/collection-v1-mock.json (newman) against it. Starts nothing itself.
# Exit code is non-zero when the mock is not running or a request fails.
# Usage: .\scripts\test-mock.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir 'compose.mock.yaml'))
. (Join-Path $PSScriptRoot 'lib\load-config.ps1')

function Test-RepairMock {
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[test-mock] Docker is not running.' -ForegroundColor Red
        return 1
    }
    if (-not (docker @composeArgs ps -q --status running repair-mock)) {
        Write-Host '[test-mock] The mock is not running. Start it with: .\scripts\run-mock.ps1' -ForegroundColor Red
        return 1
    }

    Write-Host '==> Mock API tests (Postman collection-v1-mock.json via newman)'
    docker @composeArgs run --rm -T repair-mock-api-test | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[test-mock] Mock API tests failed. If the spec changed, reload the mock with: .\scripts\run-mock.ps1' -ForegroundColor Red
        return 1
    }
    return 0
}

$savedEnv = @{}
try {
    Import-RepairConfig -Path (Join-Path $serviceDir 'config.yml') -Saved $savedEnv
    $exitCode = Test-RepairMock
}
finally {
    Restore-RepairEnv -Saved $savedEnv
}
exit $exitCode
