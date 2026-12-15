# Clearflow installer for Windows.
# Copies the app, makes a private Python environment, adds Start menu and Desktop shortcuts,
# puts the `clearflow` command on your PATH and lets you open .mmd files with Clearflow.
# CLEARFLOW_UNATTENDED=1 (set when Clearflow updates itself) skips the rendering test and opening the editor.
param(
  [string]$Target = "D:\Applications\Tools\Clearflow"
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$src  = Join-Path (Split-Path -Parent $here) "app"
if (-not (Test-Path $src)) { $src = Join-Path $here "app" }

Write-Host "Installing Clearflow to $Target"

# 1. Python 3.10 or newer
$pyExe = $null; $pyArgs = @()
foreach ($cand in @("py -3", "python", "python3")) {
  try {
    $parts = $cand.Split(" ")
    $exe = $parts[0]; $extra = @($parts | Select-Object -Skip 1)
    if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { continue }
    $v = & $exe @extra -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null
    if ($LASTEXITCODE -eq 0 -and $v -and ([version]$v -ge [version]"3.10")) { $pyExe = $exe; $pyArgs = $extra; break }
  } catch {}
}
if (-not $pyExe) {
  Write-Host "Python 3.10 or newer is needed. Install it with:  winget install Python.Python.3.12" -ForegroundColor Yellow
  Write-Host "or from https://www.python.org/downloads/ (tick 'Add python.exe to PATH'), then run this again."
  exit 1
}

# 2. Copy the app (keeps an existing Python environment)
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$appDir = Join-Path $Target "app"
if (Test-Path $appDir) { Remove-Item -Recurse -Force $appDir }
Copy-Item -Recurse -Force $src $appDir
foreach ($f in @("README.md", "LICENSE")) { Copy-Item -Force (Join-Path $here $f) $Target -ErrorAction SilentlyContinue; Copy-Item -Force (Join-Path (Split-Path -Parent $here) $f) $Target -ErrorAction SilentlyContinue }
$ex = Join-Path (Split-Path -Parent $here) "examples"; if (-not (Test-Path $ex)) { $ex = Join-Path $here "examples" }
if (Test-Path $ex) { $exOut = Join-Path $Target "examples"; New-Item -ItemType Directory -Force -Path $exOut | Out-Null; Copy-Item -Recurse -Force "$ex\*" $exOut }

# 3. Private Python environment: pywebview (the app window, using Edge WebView2) and Playwright (CLI rendering)
$venv = Join-Path $Target ".venv"
if (-not (Test-Path (Join-Path $venv "Scripts\python.exe"))) {
  & $pyExe @pyArgs -m venv $venv
  if ($LASTEXITCODE -ne 0) { throw "Making the Python environment failed." }
}
$vpy  = Join-Path $venv "Scripts\python.exe"
$vpyw = Join-Path $venv "Scripts\pythonw.exe"
& $vpy -m pip install --quiet --upgrade pip
& $vpy -m pip install --quiet -r (Join-Path $appDir "requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "Installing Python packages failed." }

# 4. The `clearflow` command
$bin = Join-Path $Target "bin"
New-Item -ItemType Directory -Force -Path $bin | Out-Null
Set-Content -Encoding ASCII -Path (Join-Path $bin "clearflow.cmd") -Value "@echo off`r`n`"$vpy`" `"$appDir\launch.pyw`" %*"
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not ($userPath -split ";" | Where-Object { $_ -eq $bin })) {
  [Environment]::SetEnvironmentVariable("Path", ($userPath.TrimEnd(";") + ";" + $bin), "User")
  Write-Host "Added $bin to your PATH (open a new terminal to use 'clearflow')."
}

# 5. Clearflow.exe (a small launcher built with the C# compiler that ships in Windows),
#    then shortcuts in the Start menu, on the Desktop and in the install folder
$icon = Join-Path $appDir "clearflow\static\icon.ico"
$exe = Join-Path $Target "Clearflow.exe"
$cs = Join-Path $here "src\Launcher.cs"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe" }
Get-Process -Name "Clearflow" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
& $csc /nologo /target:winexe /optimize "/out:$exe" "/win32icon:$icon" /r:System.dll /r:System.Core.dll /r:System.Windows.Forms.dll $cs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exe)) { throw "Building Clearflow.exe failed." }
New-Item -ItemType Directory -Force -Path (Join-Path $Target "src") | Out-Null
Copy-Item -Force $cs (Join-Path $Target "src\Launcher.cs")
$shell = New-Object -ComObject WScript.Shell
$places = @(
  (Join-Path ([Environment]::GetFolderPath("Programs")) "Clearflow.lnk"),
  (Join-Path ([Environment]::GetFolderPath("Desktop")) "Clearflow.lnk")
)
Remove-Item -Force (Join-Path $Target "Clearflow.lnk") -ErrorAction SilentlyContinue
foreach ($lnkPath in $places) {
  $lnk = $shell.CreateShortcut($lnkPath)
  $lnk.TargetPath = $exe
  $lnk.Arguments = ""
  $lnk.WorkingDirectory = $Target
  $lnk.IconLocation = "$exe,0"
  $lnk.Description = "Readable diagrams from Mermaid"
  $lnk.Save()
}

# 6. Open .mmd files with Clearflow (this user only)
$cls = "HKCU:\Software\Classes"
New-Item -Force -Path "$cls\.mmd" | Out-Null
Set-ItemProperty -Path "$cls\.mmd" -Name "(default)" -Value "Clearflow.Diagram"
New-Item -Force -Path "$cls\.mmd\OpenWithProgids" | Out-Null
New-ItemProperty -Force -Path "$cls\.mmd\OpenWithProgids" -Name "Clearflow.Diagram" -Value "" -PropertyType String | Out-Null
New-Item -Force -Path "$cls\Clearflow.Diagram\DefaultIcon" | Out-Null
Set-ItemProperty -Path "$cls\Clearflow.Diagram" -Name "(default)" -Value "Mermaid diagram"
Set-ItemProperty -Path "$cls\Clearflow.Diagram\DefaultIcon" -Name "(default)" -Value $icon
New-Item -Force -Path "$cls\Clearflow.Diagram\shell\open\command" | Out-Null
Set-ItemProperty -Path "$cls\Clearflow.Diagram\shell\open\command" -Name "(default)" -Value "`"$exe`" `"%1`""

# 7. Check rendering works, then open the editor (not when Clearflow is updating itself: it opens the editor afterwards)
if ($env:CLEARFLOW_UNATTENDED) {
  Write-Host "Clearflow updated in $Target."
  exit 0
}
$env:PYTHONPATH = $appDir
$demo = Join-Path $Target "examples\checkout.mmd"
if (Test-Path $demo) {
  & $vpy -m clearflow render $demo -o (Join-Path $Target "examples\checkout.png")
  if ($LASTEXITCODE -ne 0) { Write-Host "Rendering test failed. The editor still works; see README for help." -ForegroundColor Yellow }
}
Start-Process -FilePath $exe -WorkingDirectory $Target
Write-Host ""
Write-Host "Done. Clearflow is opening. Find it later in the Start menu or on your Desktop." -ForegroundColor Green
