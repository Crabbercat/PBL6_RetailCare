# Helpers for loading a flat config.yml ("KEY: value" per line) into the process environment.
# Environment changes made by a script persist in the PowerShell session, so every change is recorded in
# $Saved and must be undone with Restore-RepairEnv.

function Set-RepairEnv {
    param([string]$Name, [string]$Value, [hashtable]$Saved)
    if (-not $Saved.ContainsKey($Name)) { $Saved[$Name] = [Environment]::GetEnvironmentVariable($Name) }
    [Environment]::SetEnvironmentVariable($Name, $Value)
}

# Sets each KEY from the file unless it is already set in the environment.
function Import-RepairConfig {
    param([string]$Path, [hashtable]$Saved)
    if (-not (Test-Path -LiteralPath $Path)) { return }
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -cnotmatch '^\s*([A-Z_][A-Z0-9_]*)\s*:\s*(.*?)\s*$') { continue }
        $name = $Matches[1]
        if ([Environment]::GetEnvironmentVariable($name)) { continue }
        Set-RepairEnv -Name $name -Value $Matches[2] -Saved $Saved
    }
}

function Restore-RepairEnv {
    param([hashtable]$Saved)
    foreach ($name in $Saved.Keys) { [Environment]::SetEnvironmentVariable($name, $Saved[$name]) }
}
