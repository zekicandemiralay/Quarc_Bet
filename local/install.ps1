# Installs Quarc Bet for this PC's user, under %LOCALAPPDATA%\QuarcBet: the app in its own window from the Start menu,
# and the `betq` command for asking it questions. No server, no sign-in; it answers on 127.0.0.1 only.
# Run it again to update; the data is kept.
#
#   powershell -ExecutionPolicy Bypass -File local\install.ps1 [-ClaudeSkill] [-Autostart]
#   powershell -ExecutionPolicy Bypass -File local\install.ps1 -Uninstall
param([switch]$ClaudeSkill, [switch]$Autostart, [switch]$Uninstall)
$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path $env:LOCALAPPDATA 'QuarcBet'
$app = Join-Path $root 'app'
$links = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) | ForEach-Object { Join-Path $_ 'Quarc Bet.lnk' }
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Quarc Bet.lnk'
$skill = Join-Path $env:USERPROFILE '.claude\skills\quarc-bet'

function Invoke-Checked([string]$what, [scriptblock]$run) {
  & $run
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" }
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw 'Node.js 22 or newer is needed (https://nodejs.org).' }
if ([int](& $node -v).TrimStart('v').Split('.')[0] -lt 22) { throw "Node.js 22 or newer is needed; this one is $(& $node -v)." }

if (Test-Path (Join-Path $app 'local\betq.js')) { & $node (Join-Path $app 'local\betq.js') stop | Out-Host }

if ($Uninstall) {
  foreach ($link in @($links) + $startup) { if (Test-Path $link) { Remove-Item $link } }
  if (Test-Path $app) { Remove-Item $app -Recurse -Force }
  if (Test-Path (Join-Path $skill 'SKILL.md')) { Remove-Item $skill -Recurse -Force }
  $cmd = Join-Path $root 'betq.cmd'
  if (Test-Path $cmd) { Remove-Item $cmd }
  Write-Host "Removed. The data is still in $root\data."
  return
}

# The web app is built in a folder of its own: never inside a synced repository.
$build = Join-Path $env:TEMP "quarcbet-web-$PID"
New-Item -ItemType Directory -Force $build | Out-Null
try {
  foreach ($item in 'src', 'public', 'index.html', 'package.json', 'package-lock.json', 'vite.config.js', 'tailwind.config.js', 'postcss.config.js') {
    Copy-Item (Join-Path $repo "frontend\$item") $build -Recurse -Force
  }
  Push-Location $build
  try {
    Invoke-Checked 'npm ci (web)' { npm.cmd ci --no-audit --no-fund --loglevel=error }
    Invoke-Checked 'web build' { npm.cmd run build }
  } finally { Pop-Location }

  New-Item -ItemType Directory -Force $app, (Join-Path $root 'data'), (Join-Path $root 'logs') | Out-Null
  foreach ($old in 'backend\src', 'local', 'web') { if (Test-Path (Join-Path $app $old)) { Remove-Item (Join-Path $app $old) -Recurse -Force } }
  New-Item -ItemType Directory -Force (Join-Path $app 'backend'), (Join-Path $app 'local') | Out-Null
  foreach ($item in 'src', 'package.json', 'package-lock.json') { Copy-Item (Join-Path $repo "backend\$item") (Join-Path $app 'backend') -Recurse -Force }
  Copy-Item (Join-Path $repo 'local\*.js') (Join-Path $app 'local')
  Copy-Item (Join-Path $build 'dist') (Join-Path $app 'web') -Recurse
  Copy-Item (Join-Path $repo 'desktop\src-tauri\icons\icon.ico') $app -Force
} finally {
  Remove-Item $build -Recurse -Force -ErrorAction SilentlyContinue
}

Push-Location (Join-Path $app 'backend')
try { Invoke-Checked 'npm ci (server)' { npm.cmd ci --omit=dev --no-audit --no-fund --loglevel=error } } finally { Pop-Location }

Set-Content (Join-Path $root 'betq.cmd') '@node "%~dp0app\local\betq.js" %*' -Encoding ascii

$shell = New-Object -ComObject WScript.Shell
function New-BetLink([string]$path, [string]$command) {
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $node
  $link.Arguments = "`"$(Join-Path $app 'local\betq.js')`" $command"
  $link.WorkingDirectory = $app
  $link.IconLocation = Join-Path $app 'icon.ico'
  $link.WindowStyle = 7  # minimised: the console only flashes past
  $link.Save()
}
foreach ($path in $links) { New-BetLink $path 'open' }
if ($Autostart) { New-BetLink $startup 'start' }

if ($ClaudeSkill) {
  New-Item -ItemType Directory -Force $skill | Out-Null
  $text = [IO.File]::ReadAllText((Join-Path $repo 'local\claude-skill.md')).Replace('{{BETQ}}', (Join-Path $app 'local\betq.js').Replace('\', '/'))
  [IO.File]::WriteAllText((Join-Path $skill 'SKILL.md'), $text)
}

Write-Host "Installed in $root"
Write-Host "Open 'Quarc Bet' from the Start menu, or ask: $root\betq.cmd help"
