# Build into Next's normal output, then serve a separate, verified snapshot.
[CmdletBinding(DefaultParameterSetName = 'Start')]
param(
    [Parameter(ParameterSetName = 'Start')]
    [switch]$Build,
    [Parameter(ParameterSetName = 'Start')]
    [switch]$UseExistingBuild,
    [Parameter(ParameterSetName = 'Start')]
    [switch]$ReplaceDevelopmentServer,
    [Parameter(ParameterSetName = 'Stop', Mandatory)]
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'frontend/apps/web'
$dist = Join-Path $app '.next'
$preview = (New-Item -ItemType Directory -Path (Join-Path $root '.local/shiro-preview') -Force).FullName
if ((Get-Item -LiteralPath $preview).LinkType -or (Get-Item -LiteralPath (Split-Path -Parent $preview)).LinkType) {
    throw 'The preview directory must be inside the workspace and must not be a directory link.'
}
$selection = Join-Path $preview 'current.txt'
$node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$devEntry = Join-Path $app 'node_modules\next\dist\bin\next'
$sitePort = 2323
$checkPort = 2324
$refresh = $Build -or $UseExistingBuild
if ($Build -and $UseExistingBuild) { throw 'Choose either -Build or -UseExistingBuild.' }

function Find-Listener([int]$Port) {
    Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
        Select-Object -First 1
}

function Get-ServerFile([string]$Slot) {
    Join-Path $preview "$Slot/apps/web/server.js"
}

function Copy-PreviewTree([string]$Source, [string]$Destination) {
    # Mirror only inside one of our local release slots. Retain pnpm's directory links.
    $target = [IO.Path]::GetFullPath($Destination)
    $relative = [IO.Path]::GetRelativePath($preview, $target)
    if ($relative -notmatch '^slot-[ab](?:\\|$)') { throw 'Invalid preview destination.' }
    $parent = $target
    while ($parent -ne $preview) {
        if ((Test-Path -LiteralPath $parent) -and (Get-Item -LiteralPath $parent).LinkType) {
            throw "Preview destination contains a directory link: $parent"
        }
        $parent = Split-Path -Parent $parent
    }
    # Robocopy uses low nonzero exit codes to report copies and removals.
    $PSNativeCommandUseErrorActionPreference = $false
    $copyMessages = & robocopy.exe $Source $target /MIR /SJ /SL /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
    if ($LASTEXITCODE -ge 8) {
        $copyMessages | Select-Object -Last 12 | Write-Warning
        throw "Copying preview files failed ($LASTEXITCODE)."
    }
}

function Open-Preview([string]$Slot, [int]$Port) {
    $server = Get-ServerFile $Slot
    Start-Process -FilePath $node -ArgumentList ('"{0}"' -f $server) `
        -WorkingDirectory (Split-Path -Parent $server) -WindowStyle Hidden -PassThru `
        -Environment @{ HOSTNAME = 'localhost'; PORT = "$Port"; NEXT_TELEMETRY_DISABLED = '1' } `
        -RedirectStandardOutput (Join-Path $preview "$Slot-$Port.out.log") `
        -RedirectStandardError (Join-Path $preview "$Slot-$Port.err.log")
}

function Confirm-Preview([System.Diagnostics.Process]$Process, [int]$Port) {
    # Use the browser's hostname so the locale rewrite and the readiness probe agree.
    $address = "http://localhost:$Port"
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    do {
        if ($Process.HasExited) { throw "The preview process exited on port $Port." }
        try { $page = Invoke-WebRequest -Uri $address -TimeoutSec 5 } catch { $page = $null }
        if ($page -and $page.StatusCode -eq 200) { break }
        Start-Sleep -Milliseconds 300
    } while ($deadline.Elapsed.TotalSeconds -lt 15)

    # A rendered HTML response alone is insufficient. The JS must be available to hydrate it.
    if (-not $page -or $page.Content -notmatch 'src="(/_next/static/[^"?]+\.js(?:\?[^\"]*)?)"') {
        throw "The preview on port $Port did not serve a usable homepage."
    }
    $scriptUrl = [Net.WebUtility]::HtmlDecode($Matches[1])
    $asset = Invoke-WebRequest -Uri "$address$scriptUrl" -TimeoutSec 5
    if ($asset.StatusCode -ne 200 -or ($asset.Headers['Content-Type'] -join ',') -notmatch 'javascript') {
        throw "The preview on port $Port did not serve the homepage script."
    }
}

$lockPath = Join-Path $preview 'start.lock'
$lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $activeSlot = if (Test-Path -LiteralPath $selection) { (Get-Content -LiteralPath $selection -Raw).Trim() }
    if ($activeSlot -and $activeSlot -notin @('slot-a', 'slot-b')) { throw 'Invalid active preview slot.' }
    $activeServer = if ($activeSlot) { Get-ServerFile $activeSlot }
    $listener = Find-Listener $sitePort
    $devSupervisor = $null
    if ($listener) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        $isPreview = $activeServer -and $current.CommandLine -like "*$activeServer*"
        if (-not $isPreview -and $ReplaceDevelopmentServer) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($current.ParentProcessId)"
            if ($parent.CommandLine -like "*$devEntry*dev*" -and $current.CommandLine -like "*$root*next*start-server.js*") {
                $devSupervisor = $parent.ProcessId
            }
        }
        if (-not $isPreview -and -not $devSupervisor) { throw "Port $sitePort is in use by another process." }
        if ($Stop) {
            $running = Get-Process -Id $listener.OwningProcess
            $running.Kill()
            $running.WaitForExit()
            Write-Output 'Frontend preview stopped.'
            return
        }
        if ($isPreview -and -not $refresh) {
            Write-Output "Frontend preview already running at http://localhost:$sitePort"
            return
        }
    }
    if ($Stop) { return }

    $slot = $activeSlot
    if ($refresh -or -not $activeServer -or -not (Test-Path -LiteralPath $activeServer)) {
        if (Find-Listener $checkPort) { throw "Preview check port $checkPort is in use." }
        $slot = if ($activeSlot -eq 'slot-a') { 'slot-b' } else { 'slot-a' }
        if (-not $UseExistingBuild) {
            Write-Output 'Building the next frontend preview. The current preview stays online.'
            $previousDeploymentId = $env:NEXT_DEPLOYMENT_ID
            $previousCorepack = $env:COREPACK_HOME
            $env:NEXT_DEPLOYMENT_ID = 'preview-' + [guid]::NewGuid().ToString('N')
            $localCorepack = Join-Path $root '.local/corepack-shiro'
            if (-not $env:COREPACK_HOME -and (Test-Path -LiteralPath $localCorepack)) { $env:COREPACK_HOME = $localCorepack }
            Push-Location -LiteralPath $app
            try {
                & corepack pnpm run build --webpack
                if ($LASTEXITCODE -ne 0) { throw "Frontend build failed ($LASTEXITCODE)." }
            } finally {
                Pop-Location
                $env:NEXT_DEPLOYMENT_ID = $previousDeploymentId
                $env:COREPACK_HOME = $previousCorepack
            }
        }

        $candidate = Join-Path $preview $slot
        Copy-PreviewTree (Join-Path $dist 'standalone') $candidate
        Copy-PreviewTree (Join-Path $dist 'static') (Join-Path $candidate 'apps/web/.next/static')
        Copy-PreviewTree (Join-Path $app 'public') (Join-Path $candidate 'apps/web/public')
        $check = Open-Preview $slot $checkPort
        try { Confirm-Preview $check $checkPort } finally {
            if (-not $check.HasExited) { $check.Kill(); $check.WaitForExit() }
        }
    }

    # The previous server is only stopped after the new snapshot has passed its checks.
    if ($listener) {
        $stillListening = Find-Listener $sitePort
        if ($stillListening -and $stillListening.OwningProcess -ne $listener.OwningProcess) {
            $newListener = Get-CimInstance Win32_Process -Filter "ProcessId=$($stillListening.OwningProcess)"
            if (-not $devSupervisor -or $newListener.ParentProcessId -ne $devSupervisor) {
                throw 'The frontend listener changed during the build. Run the preview command again.'
            }
        }
        if ($devSupervisor) { Stop-Process -Id $devSupervisor -ErrorAction SilentlyContinue }
        if ($stillListening) {
            $previous = Get-Process -Id $stillListening.OwningProcess -ErrorAction SilentlyContinue
            if ($previous) { $previous.Kill(); $previous.WaitForExit() }
        }
    }

    $started = $null
    try {
        $started = Open-Preview $slot $sitePort
        Confirm-Preview $started $sitePort
        Set-Content -LiteralPath $selection -Value $slot -Encoding ascii
    } catch {
        if ($started -and -not $started.HasExited) { $started.Kill(); $started.WaitForExit() }
        if ($activeSlot -and $activeSlot -ne $slot) {
            $restored = Open-Preview $activeSlot $sitePort
            Confirm-Preview $restored $sitePort
            Write-Output 'The previous preview has been restored.'
        }
        throw
    }
    Write-Output "Frontend preview ready at http://localhost:$sitePort"
} finally {
    $lock.Dispose()
}
