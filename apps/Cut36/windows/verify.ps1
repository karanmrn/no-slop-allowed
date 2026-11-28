$ErrorActionPreference = 'Stop'
$target = Join-Path $env:RUNNER_TEMP 'Installed Cut36'
$exe = Join-Path $PSScriptRoot 'dist/Cut36-Windows-x64.exe'
$install = Start-Process $exe -ArgumentList @('/S',"/D=$target") -Wait -PassThru
if ($install.ExitCode) { throw "Installer exited $($install.ExitCode)" }
$proof = Join-Path $env:RUNNER_TEMP 'cut36-studio-check.txt'
$check = Start-Process "$target/Cut36.exe" -ArgumentList @('--verify-install', "`"$proof`"") -Wait -PassThru
if ($check.ExitCode -or !(Test-Path $proof)) { throw "Installed desktop launcher failed: $($check.ExitCode)" }
Get-Content $proof
$env:PATH = "$target/media;$env:PATH"
& "$target/runtime/python.exe" -c "import PIL,studio,cut36.editor; print(PIL.__version__,studio.ROOT)"
if ($LASTEXITCODE) { throw 'Bundled Python import failed' }
& "$target/media/ffmpeg.exe" -version | Select-Object -First 2
& "$target/media/ffprobe.exe" -version | Select-Object -First 2
& "$target/runtime/python.exe" "$PSScriptRoot/smoke.py" "$env:RUNNER_TEMP"
if ($LASTEXITCODE) { throw 'Bundled render smoke check failed' }
