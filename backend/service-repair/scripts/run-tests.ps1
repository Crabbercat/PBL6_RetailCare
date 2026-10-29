# Lint the OpenAPI contract, start Repair Service in an isolated stack, run mvn verify + Postman API tests, then tear
# everything down.
# Uses its own compose project (service-repair-test) with a temporary PostgreSQL (repair-test-db) and no host
# port, so it never touches the shared database and runs next to the infrastructure stack.
# Exit code is non-zero when any step fails.
# Usage: .\scripts\run-tests.ps1

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir 'compose.test.yaml'))

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host '[run-tests] Docker is not running.' -ForegroundColor Red
    exit 1
}
docker volume create service-repair-maven-repo *> $null

$lint = 'FAIL'; $startup = 'FAIL'; $verify = 'FAIL'; $api = 'SKIP'
try {
    Write-Host '==> [1/4] Contract lint (openapi-v1.yaml via redocly)'
    docker @composeArgs run --rm -T repair-contract-lint
    if ($LASTEXITCODE -eq 0) { $lint = 'OK' }

    Write-Host '==> [2/4] Building and starting repair-test-db + service-repair'
    docker @composeArgs up -d --build --wait repair-test-db service-repair
    if ($LASTEXITCODE -eq 0) { $startup = 'OK' } else { docker @composeArgs logs --tail 100 service-repair }

    Write-Host '==> [3/4] mvn verify'
    docker @composeArgs run --rm -T repair-verify
    if ($LASTEXITCODE -eq 0) { $verify = 'OK' }

    if ($startup -eq 'OK') {
        Write-Host '==> [4/4] API tests (Postman collection-v1.json via newman)'
        docker @composeArgs run --rm -T repair-api-test
        if ($LASTEXITCODE -eq 0) {
            $api = 'OK'
        } else {
            $api = 'FAIL'
            Write-Host '--- service-repair logs (last 50 lines) ---'
            docker @composeArgs logs --tail 50 service-repair
        }
    } else {
        Write-Host '==> [4/4] API tests skipped: service did not start'
    }
}
finally {
    Write-Host ''
    Write-Host '==> Tearing down test stack'
    docker @composeArgs down -v --remove-orphans *> $null
}

Write-Host ''
Write-Host '==> Summary'
'  {0,-16} {1}' -f 'contract lint', $lint | Write-Host
'  {0,-16} {1}' -f 'service startup', $startup | Write-Host
'  {0,-16} {1}' -f 'mvn verify', $verify | Write-Host
'  {0,-16} {1}' -f 'API tests', $api | Write-Host

if ($lint -eq 'OK' -and $startup -eq 'OK' -and $verify -eq 'OK' -and $api -eq 'OK') { exit 0 } else { exit 1 }
