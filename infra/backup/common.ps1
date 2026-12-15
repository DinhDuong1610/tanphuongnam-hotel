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
