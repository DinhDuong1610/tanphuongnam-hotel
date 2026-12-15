param([string]$BackupDir = $(if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { './backups' }),
      [int]$RetentionDays = $(if ($env:RETENTION_DAYS) { [int]$env:RETENTION_DAYS } else { 14 }))
. "$PSScriptRoot/common.ps1"
if ($RetentionDays -lt 1) { throw 'RetentionDays must be positive' }
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$directory = (Resolve-Path -LiteralPath $BackupDir).Path
$archive = Join-Path $directory ("tpn_{0}_{1}.dump.gz" -f [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ'), [Guid]::NewGuid().ToString('N'))
$tempDump = "$archive.dump"
$container = if ($env:POSTGRES_CONTAINER) { $env:POSTGRES_CONTAINER } else { 'tpn-dev-postgres-1' }
$user = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { 'tpn' }
$database = if ($env:POSTGRES_DB) { $env:POSTGRES_DB } else { 'tpn' }
$remote = '/tmp/tpn-backup-' + [Guid]::NewGuid().ToString('N')
$previousDatabase = $env:PGDATABASE
try {
    if ($env:DATABASE_URL) {
        $env:PGDATABASE = $env:DATABASE_URL
        Invoke-PgTool (Get-PgTool 'pg_dump') @('--dbname', $env:DATABASE_URL, '--no-password', '--format=custom', '--no-owner', '--no-acl', '--file', $tempDump)
    } else {
        Invoke-PgTool 'docker' @('exec', $container, 'pg_dump', '--no-password', '-U', $user, '-d', $database, '--format=custom', '--no-owner', '--no-acl', '--file', $remote)
        Invoke-PgTool 'docker' @('cp', "${container}:$remote", $tempDump)
    }
    Copy-Gzip $tempDump "$archive.partial" $false
    Move-Item -LiteralPath "$archive.partial" -Destination $archive
    Get-ChildItem -LiteralPath $directory -Filter 'tpn_*.dump.gz' -File | Where-Object { $_.LastWriteTimeUtc -lt [DateTime]::UtcNow.AddDays(-$RetentionDays) } | ForEach-Object { Remove-Item -LiteralPath $_.FullName }
    Write-Output "Backup created: $archive"
} finally {
    $env:PGDATABASE = $previousDatabase
    if (Test-Path -LiteralPath $tempDump) { Remove-Item -LiteralPath $tempDump }
    if (Test-Path -LiteralPath "$archive.partial") { Remove-Item -LiteralPath "$archive.partial" }
    if (-not $env:DATABASE_URL) { & docker exec $container rm -f -- $remote }
}
