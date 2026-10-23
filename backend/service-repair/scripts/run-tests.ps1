# Start Repair Service in an isolated stack, run mvn verify + Postman API tests, then tear everything down.
# Uses its own compose project (service-repair-test), a random host port and a temporary PostgreSQL
# (repair-test-db) instead of the shared one, so it does not touch a stack started by run-service.ps1.
# Exit code is non-zero when any step fails.
# Usage: .\scripts\run-tests.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir 'compose.yaml'), '-f', (Join-Path $serviceDir 'compose.test.yaml'))
. (Join-Path $PSScriptRoot 'lib\load-config.ps1')

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host '[run-tests] Docker is not running.' -ForegroundColor Red
    exit 1
}
docker volume create service-repair-maven-repo *> $null

$savedEnv = @{}
$startup = 'FAIL'; $verify = 'FAIL'; $api = 'SKIP'
try {
    Import-RepairConfig -Path (Join-Path $serviceDir 'config.yml') -Saved $savedEnv
    # Point service-repair and repair-verify at repair-test-db instead of the shared database.
    Set-RepairEnv -Name 'COMPOSE_PROJECT_NAME' -Value 'service-repair-test' -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_SERVICE_PORT' -Value '0' -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_DB_HOST' -Value 'repair-test-db' -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_DB_PORT' -Value '5432' -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_DB_NAME' -Value $env:REPAIR_TEST_DB_NAME -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_DB_USER' -Value $env:REPAIR_TEST_DB_USER -Saved $savedEnv
    Set-RepairEnv -Name 'REPAIR_DB_PASSWORD' -Value $env:REPAIR_TEST_DB_PASSWORD -Saved $savedEnv

    Write-Host '==> [1/3] Building and starting repair-test-db + service-repair'
    docker @composeArgs up -d --build --wait repair-test-db service-repair
    if ($LASTEXITCODE -eq 0) { $startup = 'OK' } else { docker @composeArgs logs --tail 100 service-repair }

    Write-Host '==> [2/3] mvn verify'
    docker @composeArgs run --rm -T repair-verify
    if ($LASTEXITCODE -eq 0) { $verify = 'OK' }

    if ($startup -eq 'OK') {
        Write-Host '==> [3/3] API tests (Postman collection-v1.json via newman)'
        docker @composeArgs run --rm -T repair-api-test
        if ($LASTEXITCODE -eq 0) {
            $api = 'OK'
        } else {
            $api = 'FAIL'
            Write-Host '--- service-repair logs (last 50 lines) ---'
            docker @composeArgs logs --tail 50 service-repair
        }
    } else {
        Write-Host '==> [3/3] API tests skipped: service did not start'
    }
}
finally {
    Write-Host ''
    Write-Host '==> Tearing down test stack'
    docker @composeArgs down -v --remove-orphans *> $null
    Restore-RepairEnv -Saved $savedEnv
}

Write-Host ''
Write-Host '==> Summary'
'  {0,-16} {1}' -f 'service startup', $startup | Write-Host
'  {0,-16} {1}' -f 'mvn verify', $verify | Write-Host
'  {0,-16} {1}' -f 'API tests', $api | Write-Host

if ($startup -eq 'OK' -and $verify -eq 'OK' -and $api -eq 'OK') { exit 0 } else { exit 1 }
