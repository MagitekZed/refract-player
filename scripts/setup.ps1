# Sets Refract up on this computer: the programs it needs, its own packages, the models that read a song.
# Run it by double-clicking setup.cmd in the folder above. It can be run again at any time: what is there already is
# left alone, and a download that broke off goes on where it stopped.
#
#   setup.cmd            asks before it installs or downloads anything
#   setup.cmd -Yes       takes the usual answer to every question
#   setup.cmd -DryRun    says what it would do, and changes nothing
#
# (Windows PowerShell 5.1, which every Windows 10 and 11 has. Plain ASCII: it reads a file without a mark as ANSI.)
param([switch]$Yes, [switch]$DryRun, [string]$Songs)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$rig = Join-Path $root 'rig'
$analysis = Join-Path $root 'analysis'

function Write-Head([string]$text) { Write-Host ''; Write-Host $text -ForegroundColor Cyan }
function Write-Good([string]$text) { Write-Host "  ok   $text" -ForegroundColor Green }
function Write-Note([string]$text) { Write-Host "  !    $text" -ForegroundColor Yellow }
function Stop-Setup([string]$text) { Write-Host ''; Write-Host "  $text" -ForegroundColor Red; exit 1 }
function Read-Yes([string]$question) {
  if ($Yes -or $DryRun) { return $true }
  $a = Read-Host "  $question [Y/n]"
  return ($a -eq '' -or $a -match '^\s*[yY]')
}
function Test-Program([string]$name) { return [bool](Get-Command $name -CommandType Application -ErrorAction SilentlyContinue) }
# a program installed a moment ago is on the PATH of windows opened from now on: read it again for this one
function Update-Path {
  $new = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User')) -join ';'
  $have = $env:Path -split ';'
  $env:Path = (@($have) + @($new -split ';' | Where-Object { $_ -and $have -notcontains $_ })) -join ';'
}
# a step that must work: its command, and what to say where it does not
function Invoke-Step([string]$folder, [string]$program, [string[]]$with, [string]$otherwise) {
  Write-Host "  > $program $($with -join ' ')" -ForegroundColor DarkGray
  if ($DryRun) { return }
  Push-Location -LiteralPath $folder
  try { & $program @with } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { Stop-Setup $otherwise }
}
# (Node 22.18 is the first that runs the planner's TypeScript as it is)
function Test-Node {
  if (-not (Test-Program 'node')) { return $false }
  $v = (& node --version) -replace '^v', '' -split '\.'
  return ([int]$v[0] -gt 22) -or ([int]$v[0] -eq 22 -and [int]$v[1] -ge 18)
}

Write-Host ''
Write-Host 'Refract: setting up' -ForegroundColor White
Write-Host @'

  This installs, after asking:
    - the programs it runs on, where they are missing: Node.js, Git, uv (for Python), ffmpeg,
      and Microsoft's Visual C++ runtime
    - its own packages: about 100 MB for the player, 3 GB for the song analysis (5 GB on the disk)
    - the models that listen to a song: about 9.5 GB, each from its own authors' page

  The models are for personal, non-commercial use. One of them asks for a free Hugging Face account.
  What each is, its size and its licence: README.md, or the list shown before the download.
'@
if ($DryRun) { Write-Note 'A dry run: nothing is installed, downloaded or written.' }
if (-not (Read-Yes 'Go on?')) { exit 0 }

# ---------------------------------------------------------------- the computer
Write-Head '1. This computer'
if (-not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { Stop-Setup 'The song analysis runs on 64-bit Windows on an Intel or AMD processor.' }
if ($root -match '^\\\\') { Stop-Setup 'Put this folder on a drive of this computer (C:\Refract, say) and start again.' }
if ($root -match '[^\x20-\x7E]') { Stop-Setup 'The song analysis cannot start from a folder with an accented or non-Latin letter in its path. Move this folder to C:\Refract and start again.' }
foreach ($o in $env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial) {
  if ($o -and "$root\".StartsWith("$o\", [StringComparison]::OrdinalIgnoreCase)) { Stop-Setup 'This folder is inside OneDrive, which would upload all of it (the Desktop and Documents often are). Move it to C:\Refract and start again.' }
}
if ($root.Length -gt 90) { Write-Note "This folder's path is long, and some packages may not fit under it. If a step below fails, move it to C:\Refract." }
$card = $null
if (Test-Program 'nvidia-smi') {
  # (all of its lines first: cut short by a pipe, it ends with an error)
  $lines = @(& nvidia-smi --query-gpu=name,memory.total,compute_cap --format=csv,noheader,nounits)
  if ($LASTEXITCODE -eq 0 -and $lines.Count) { $card = $lines[0] -split '\s*,\s*' }
}
if (-not $card) {
  Write-Note 'No NVIDIA card found, or its driver is missing. Songs are read by models that need one:'
  Write-Note 'without it each song takes a very long time on the processor. (AMD and Intel cards do not help here.)'
  if (-not (Read-Yes 'Set up all the same?')) { exit 0 }
} else {
  $gb = [math]::Round([double]$card[1] / 1024)
  # (in the invariant culture: a comma is the decimal point of many a Windows)
  $kind = 0.0; [void][double]::TryParse($card[2], [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$kind)
  if ($kind -gt 0 -and $kind -lt 7.5) { Write-Note "$($card[0]): too old for the song analysis, which takes an RTX 20 series card or newer. Songs would be read on the processor, very slowly." }
  elseif ($gb -lt 8) { Write-Note "$($card[0]), $gb GB: 8 GB is advised. Close other games before you add a song." }
  else { Write-Good "$($card[0]), $gb GB" }
}
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$small = $ram -lt 24
if ($small) { Write-Note "$ram GB of memory: 32 GB is advised. The lighter analysis is offered below." } else { Write-Good "$ram GB of memory" }
$free = [math]::Round((Get-PSDrive ($env:USERPROFILE.Substring(0, 1))).Free / 1GB)
if ($free -lt 20) { Write-Note "$free GB free on $($env:USERPROFILE.Substring(0, 2)): the whole of it wants about 20 GB there." } else { Write-Good "$free GB free on $($env:USERPROFILE.Substring(0, 2))" }

if ($root.Substring(0, 1) -ne $env:USERPROFILE.Substring(0, 1)) {
  $here = [math]::Round((Get-PSDrive $root.Substring(0, 1)).Free / 1GB)
  if ($here -lt 8) { Write-Note "$here GB free on $($root.Substring(0, 2)), where this folder is: its packages want 6 GB there." }
}

# ---------------------------------------------------------------- the programs
Write-Head '2. Programs'
$wanted = @(
  # (24: the one Refract is made with)
  @{ name = 'Node.js'; id = 'OpenJS.NodeJS.24'; page = 'https://nodejs.org'; here = { Test-Node } },
  @{ name = 'Git'; id = 'Git.Git'; page = 'https://git-scm.com'; here = { Test-Program 'git' } },
  @{ name = 'uv'; id = 'astral-sh.uv'; page = 'https://docs.astral.sh/uv'; here = { Test-Program 'uv' } },
  @{ name = 'ffmpeg'; id = 'Gyan.FFmpeg'; page = 'https://www.gyan.dev/ffmpeg/builds'; here = { (Test-Program 'ffmpeg') -and (Test-Program 'ffprobe') } },
  # (after uv, which brings it along where winget installs it: PyTorch does not start without)
  @{ name = 'Visual C++ runtime'; id = 'Microsoft.VCRedist.2015+.x64'; page = 'https://aka.ms/vs/17/release/vc_redist.x64.exe'; here = { (Test-Path "$env:SystemRoot\System32\msvcp140_1.dll") -and (Test-Path "$env:SystemRoot\System32\vcruntime140_1.dll") } }
)
$missing = @($wanted | Where-Object { -not (& $_.here) })
foreach ($p in $wanted) { if ($missing -notcontains $p) { Write-Good $p.name } }
if ($missing.Count) {
  Write-Note "missing, or too old: $(($missing | ForEach-Object { $_.name }) -join ', ')"
  if (-not (Test-Program 'winget')) {
    foreach ($p in $missing) { Write-Host "       $($p.name): $($p.page)" }
    Stop-Setup 'Install these, then run setup.cmd again.'
  }
  if (-not (Read-Yes "Install with winget, Windows' own installer? (It takes their licences as accepted.)")) { Stop-Setup 'Install them yourself, then run setup.cmd again.' }
  foreach ($p in $missing) {
    if (-not $DryRun -and (& $p.here)) { continue }
    Write-Host "  > winget install $($p.id)" -ForegroundColor DarkGray
    if (-not $DryRun) { & winget install --id $p.id --exact --source winget --accept-source-agreements --accept-package-agreements }
  }
  if (-not $DryRun) {
    Update-Path
    $still = @($missing | Where-Object { -not (& $_.here) })
    if ($still.Count -and $still[0].name -eq 'Node.js' -and (Test-Program 'node')) { Stop-Setup "An older Node.js comes first on this computer: $((Get-Command node -CommandType Application | Select-Object -First 1).Source). Remove or update it, then run setup.cmd again." }
    if ($still.Count) { Stop-Setup "Not found yet: $(($still | ForEach-Object { $_.name }) -join ', '). Close this window and run setup.cmd again; if that does not help, install them from: $(($still | ForEach-Object { $_.page }) -join ' , ')" }
    Write-Good 'installed'
  }
}

# ---------------------------------------------------------------- the settings
Write-Head '3. Where your songs are kept'
$settings = Join-Path $analysis 'tracks.local.json'
if (Test-Path -LiteralPath $settings) {
  Write-Good "as set in $settings"
  if ($Songs) { Write-Note "The songs folder is set already, and is left as it is: to move it, change work_dir in that file." }
}
else {
  $usual = Join-Path $env:USERPROFILE 'RefractSongs'
  Write-Host '  Each song you add takes about 0.2 GB there. (Your own music files stay where they are.)'
  $where = $Songs
  if (-not $where -and -not $Yes -and -not $DryRun) { $where = Read-Host "  Folder [$usual]" }
  if (-not $where) { $where = $usual }
  $where = $where.Trim().Trim('"')
  if ($where -match '^[\\/]{2}' -or $where -notmatch '^[A-Za-z]:[\\/]') { Stop-Setup "Give a folder on a drive of this computer, like D:\RefractSongs (this was: $where)." }
  $asked = [ordered]@{ tracks = @{}; work_dir = $where.Replace('\', '/') }
  if ($small -and (Read-Yes "Use the lighter analysis? (For $ram GB of memory: it does not tell verse from chorus, nor the kind of music.)")) { $asked.profile = 'dev' }
  if (-not $DryRun) {
    New-Item -ItemType Directory -Force $where | Out-Null
    # (without the mark Set-Content would put at its head)
    [IO.File]::WriteAllText($settings, (($asked | ConvertTo-Json) + "`n"), (New-Object Text.UTF8Encoding $false))
  }
  Write-Good "$where"
}

# ---------------------------------------------------------------- its own packages
Write-Head '4. The player'
# (npm.cmd: Windows does not let PowerShell run npm's own script until it is told to)
# (only where it is not there as it should be: npm takes the whole of it away first, also from under a player that is running)
$lock = (Get-FileHash -LiteralPath (Join-Path $rig 'package-lock.json')).Hash
$stamp = Join-Path $rig 'node_modules\.refract-lock'
if ((Test-Path -LiteralPath $stamp) -and (Get-Content -LiteralPath $stamp -TotalCount 1) -eq $lock) { Write-Good 'here already' }
else {
  Invoke-Step $rig 'npm.cmd' @('ci', '--no-fund', '--no-audit') "The player did not install: see the lines above. If Refract is running, close its black window; then run setup.cmd again."
  if (-not $DryRun) { [IO.File]::WriteAllText($stamp, $lock) }
  Write-Good 'the player'
}

Write-Head '5. The song analysis (the first time: 3 GB to download)'
Invoke-Step $analysis 'uv' @('sync', '--frozen') 'The analysis did not install: see the lines above, then run setup.cmd again. If a path is too long, move this folder to C:\Refract.'
Write-Good 'the analysis'

# ---------------------------------------------------------------- the models
Write-Head '6. The models'
if ($DryRun) {
  Write-Host '  > uv run --frozen refract models --fetch' -ForegroundColor DarkGray
} else {
  Push-Location -LiteralPath $analysis
  try {
    & uv run --frozen refract models
    if ($LASTEXITCODE -ne 0 -and (Read-Yes 'Download them now? (It can be left running; closed, it goes on from there the next time.)')) {
      # the one that asks for the person first: the rest can then come while they are away
      for ($try = 1; $try -le 5; $try++) {
        $found = & uv run --frozen refract check --json | Out-String | ConvertFrom-Json
        if ($found.notes_model -ne 'login' -and $found.notes_model -ne 'accept') { break }
        if ($Yes) { Write-Note 'The notes model waits for you: run setup.cmd without -Yes to accept its licence.'; break }
        $page = "https://huggingface.co/$($found.notes_repo)"
        Write-Head $(if ($try -eq 1) { 'One model needs your own yes' } elseif ($found.notes_model -eq 'accept') { 'Signed in, but its licence is not accepted yet with this account' } else { 'That token did not do' })
        Write-Host '  The notes model asks everyone to accept its licence, with a free Hugging Face account.'
        Write-Host "    1. $page"
        Write-Host '       Sign in there (or sign up), read its terms and accept them. Access is given at once.'
        if ($found.notes_model -eq 'login') {
          Write-Host '    2. https://huggingface.co/settings/tokens'
          Write-Host '       Press "Create new token", choose the type "Read", give it any name, and copy it.'
          Write-Host '    3. Come back here. A right click pastes it; nothing shows as you do. Then press Enter.'
          Write-Host '       If it asks about a "git credential", answer n.'
        }
        if (-not (Read-Yes 'Open the page in your browser? (n: go on without it. No song can be analysed until it is here.)')) { break }
        Start-Process $page
        if ($found.notes_model -eq 'login') {
          Start-Process 'https://huggingface.co/settings/tokens'
          [void](Read-Host '  When you have accepted the terms and copied a token, press Enter')
          & uv run --frozen hf auth login
        } else { [void](Read-Host '  When you have accepted the terms, press Enter') }
      }
      & uv run --frozen refract models --fetch
      if ($LASTEXITCODE -eq 1) { Write-Note 'Not everything came. Run setup.cmd again to go on where it stopped.' }
    }
    Write-Head '7. Is all of it there?'
    & uv run --frozen refract check
    $ready = $LASTEXITCODE -eq 0
  } finally { Pop-Location }
  Write-Host ''
  if ($ready) { Write-Host '  Done. Start it with start.cmd, and add a song there.' -ForegroundColor Green }
  else { Write-Host '  Not quite: see the lines marked NO above, then run setup.cmd again.' -ForegroundColor Yellow; exit 1 }
}
