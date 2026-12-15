$ErrorActionPreference = 'Stop'
function Invoke-PgTool([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool failed (exit $LASTEXITCODE)" }
}
function Get-PgTool([string]$Name) {
    if ($env:PG_BIN) { return (Join-Path $env:PG_BIN "$Name.exe") }
    return $Name
}
function Copy-Gzip([string]$Source, [string]$Destination, [bool]$Decompress) {
    $inputStream = [IO.File]::OpenRead($Source)
    try {
        $outputStream = [IO.File]::Create($Destination)
        try {
            if ($Decompress) {
                $gzip = New-Object IO.Compression.GZipStream($inputStream, [IO.Compression.CompressionMode]::Decompress, $true)
                try { $gzip.CopyTo($outputStream) } finally { $gzip.Dispose() }
            } else {
                $gzip = New-Object IO.Compression.GZipStream($outputStream, [IO.Compression.CompressionMode]::Compress, $true)
                try { $inputStream.CopyTo($gzip) } finally { $gzip.Dispose() }
            }
        } finally { $outputStream.Dispose() }
    } finally { $inputStream.Dispose() }
}
# DECISIONS #49: connection details go through PG* environment variables and a private
# temporary PGPASSFILE only; DATABASE_URL is never passed on a command line.
function Test-PgDirectMode { return [bool]($env:DATABASE_URL -or $env:PGHOST) }
function Save-PgEnv {
    $saved = @{}
    foreach ($name in 'DATABASE_URL','PGHOST','PGPORT','PGUSER','PGDATABASE','PGPASSFILE','PGSSLMODE') {
        $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    }
    return $saved
}
function Restore-PgEnv([hashtable]$Saved, [string]$PassFile) {
    if ($PassFile -and (Test-Path -LiteralPath $PassFile)) { Remove-Item -LiteralPath $PassFile -Force }
    foreach ($name in $Saved.Keys) { [Environment]::SetEnvironmentVariable($name, $Saved[$name], 'Process') }
}
# Converts DATABASE_URL to PG* variables; returns the temporary PGPASSFILE path (or $null).
function Set-PgEnvFromUrl {
    if (-not $env:DATABASE_URL) { return $null }
    $uri = [Uri]$env:DATABASE_URL
    if ($uri.Scheme -notin @('postgres', 'postgresql') -or -not $uri.Host -or $uri.AbsolutePath.Length -le 1) {
        throw 'DATABASE_URL must look like postgresql://user:password@host[:port]/database'
    }
    $userInfo = $uri.UserInfo.Split(':', 2)
    $env:PGHOST = $uri.Host
    $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
    $env:PGUSER = [Uri]::UnescapeDataString($userInfo[0])
    $env:PGDATABASE = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
    if ($uri.Query -match '[?&]sslmode=([a-z-]+)') { $env:PGSSLMODE = $Matches[1] }
    $passFile = $null
    if ($userInfo.Length -eq 2 -and $userInfo[1]) {
        $password = [Uri]::UnescapeDataString($userInfo[1]).Replace('\', '\\').Replace(':', '\:')
        $passFile = [IO.Path]::GetTempFileName()
        [IO.File]::WriteAllText($passFile, "*:*:*:*:$password`n", (New-Object Text.UTF8Encoding($false)))
        $env:PGPASSFILE = $passFile
    }
    Remove-Item Env:DATABASE_URL
    return $passFile
}
