param([Parameter(Mandatory=$true)][string]$Archive,
      [string]$RestoreDb = $env:RESTORE_DB)
. "$PSScriptRoot/common.ps1"
if (-not $RestoreDb) { throw 'Explicit RestoreDb is required' }
$archivePath = (Resolve-Path -LiteralPath $Archive).Path
$tempDump = Join-Path ([IO.Path]::GetTempPath()) ('tpn-restore-' + [Guid]::NewGuid().ToString('N') + '.dump')
$container = if ($env:POSTGRES_CONTAINER) { $env:POSTGRES_CONTAINER } else { 'tpn-dev-postgres-1' }
$user = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { 'tpn' }
$remote = '/tmp/tpn-restore-' + [Guid]::NewGuid().ToString('N')
$previousDatabase = $env:PGDATABASE
try {
    $check = "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')"
    if ($env:DATABASE_URL) {
        $env:PGDATABASE = $env:DATABASE_URL
        $actual = Invoke-PgTool (Get-PgTool 'psql') @('--dbname', $env:DATABASE_URL, '--no-password', '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT current_database()')
        if ($actual.Trim() -ne $RestoreDb) { throw 'Target database mismatch' }
        $count = Invoke-PgTool (Get-PgTool 'psql') @('--dbname', $env:DATABASE_URL, '--no-password', '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', $check)
    } else {
        $count = Invoke-PgTool 'docker' @('exec', $container, 'psql', '--no-password', '-U', $user, '-d', $RestoreDb, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', $check)
    }
    if ([int]$count -ne 0) { throw 'Destination must be empty' }
    Copy-Gzip $archivePath $tempDump $true
    if ($env:DATABASE_URL) {
        Invoke-PgTool (Get-PgTool 'pg_restore') @('--dbname', $env:DATABASE_URL, '--no-password', '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', $tempDump)
    } else {
        Invoke-PgTool 'docker' @('cp', $tempDump, "${container}:$remote")
        Invoke-PgTool 'docker' @('exec', $container, 'pg_restore', '--no-password', '-U', $user, '-d', $RestoreDb, '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', $remote)
    }
    Write-Output "Restored database: $RestoreDb"
} finally {
    $env:PGDATABASE = $previousDatabase
    if (Test-Path -LiteralPath $tempDump) { Remove-Item -LiteralPath $tempDump }
    if (-not $env:DATABASE_URL) { & docker exec $container rm -f -- $remote }
}
