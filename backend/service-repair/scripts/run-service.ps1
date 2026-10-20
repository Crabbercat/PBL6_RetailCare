# Build and start Repair Service in the background on the shared PostgreSQL of infrastructure/docker-compose.yml,
# using the settings in config.yml.
# Usage: .\scripts\run-service.ps1     Stop: docker compose -p service-repair down

# Not 'Stop': Windows PowerShell 5.1 turns redirected native stderr (docker progress output) into terminating errors.
$ErrorActionPreference = 'Continue'

$serviceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeArgs = @('compose', '-f', (Join-Path $serviceDir 'compose.yaml'), '-f', (Join-Path $serviceDir 'compose.dev.yaml'))
. (Join-Path $PSScriptRoot 'lib\load-config.ps1')

function Start-RepairService {
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[run-service] Docker is not running.' -ForegroundColor Red
        return 1
    }
    # Probe the shared PostgreSQL from inside its network; a leftover network alone does not mean it is running.
    docker run --rm --network $env:REPAIR_SHARED_DB_NETWORK postgres:16-alpine pg_isready -q -t 5 -h $env:REPAIR_DB_HOST -p $env:REPAIR_DB_PORT *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[run-service] Shared PostgreSQL $($env:REPAIR_DB_HOST):$($env:REPAIR_DB_PORT) on network '$($env:REPAIR_SHARED_DB_NETWORK)' is not reachable." -ForegroundColor Red
        Write-Host '              Start it with: docker compose -f infrastructure/docker-compose.yml up -d postgres'
        return 1
    }

    Write-Host '==> Building and starting service-repair'
    docker @composeArgs up -d --build --wait service-repair | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[run-service] service-repair failed to become healthy. Last logs:' -ForegroundColor Red
        docker @composeArgs logs --tail 100 service-repair | Out-Host
        return 1
    }

    $port = ((docker @composeArgs port service-repair 8080) -split ':')[-1]
    Write-Host ''
    Write-Host "Repair Service is up: http://localhost:$port/api/repair-service/v1"
    Write-Host "  Health : http://localhost:$port/actuator/health"
    Write-Host "  DB     : $($env:REPAIR_DB_HOST):$($env:REPAIR_DB_PORT)/$($env:REPAIR_DB_NAME) on network $($env:REPAIR_SHARED_DB_NETWORK) (shared)"
    Write-Host '  Logs   : docker compose -p service-repair logs -f service-repair'
    Write-Host '  Stop   : docker compose -p service-repair down'
    return 0
}

$savedEnv = @{}
try {
    Import-RepairConfig -Path (Join-Path $serviceDir 'config.yml') -Saved $savedEnv
    $exitCode = Start-RepairService
}
finally {
    Restore-RepairEnv -Saved $savedEnv
}
exit $exitCode
