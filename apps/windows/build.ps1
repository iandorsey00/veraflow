[CmdletBinding()]
param(
    [ValidateSet('win-x64', 'win-arm64')]
    [string]$Runtime = 'win-x64',
    [switch]$Smoke
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path

Push-Location $root
try {
    & node ./node_modules/typescript/bin/tsc --noEmit -p apps/windows/tsconfig.json
    if ($LASTEXITCODE) { throw 'The Windows engine type check failed.' }
    & node scripts/build-windows-engine.mjs
    if ($LASTEXITCODE) { throw 'The shared engine build failed.' }
    & dotnet run --project apps/windows/Smoke/VeraFlow.Smoke.csproj -c Release -- "$root"
    if ($LASTEXITCODE) { throw 'The shared engine smoke checks failed.' }

    $destination = Join-Path $PSScriptRoot ".build/$Runtime"
    & dotnet publish apps/windows/Desktop/VeraFlow.Windows.csproj -c Release -r $Runtime --self-contained true -o $destination
    if ($LASTEXITCODE) { throw 'The Windows app publish failed.' }
    & dotnet publish apps/windows/Bridge/VeraFlow.Bridge.csproj -c Release -r $Runtime --self-contained true -o $destination
    if ($LASTEXITCODE) { throw "The Windows bridge publish failed." }

    if ($Smoke) {
        $fixture = Join-Path $root 'examples/source/profiles/troubleshooting-demo.veraflow'
        $smokeLog = [IO.Path]::GetTempFileName()
        try {
            $app = Start-Process -FilePath (Join-Path $destination 'VeraFlow.Windows.exe') -ArgumentList @('--smoke', ('"{0}"' -f $fixture), ('"{0}"' -f $smokeLog)) -PassThru
            if (!$app.WaitForExit(30000)) {
                $app.Kill()
                throw 'The Windows UI smoke test did not exit within 30 seconds.'
            }
            if ($app.ExitCode -ne 0) {
                $details = Get-Content -Raw $smokeLog
                throw "The Windows UI smoke test exited with code $($app.ExitCode). ${details}"
            }
            Write-Output "PASS Windows UI smoke, including Desktop library migration and rollback."
        }
        finally {
            Remove-Item -LiteralPath $smokeLog
        }
    }
    Write-Output "VeraFlow for Windows: $destination"
}
finally {
    Pop-Location
}
