<#
.SYNOPSIS
  Build and publish a new KarNetra Android APK + Web/PWA update in one command.
.EXAMPLE
  .\scripts\release-apk.ps1 -Version "1.0.1" -Notes "Improved map rendering and field photo upload"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [int]$VersionCode = 0,

    [string]$Notes = "Bug fixes, performance improvements, and latest map updates.",

    [string]$ApiBase = "",

    [switch]$ForceUpdate
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$ReleaseFile = Join-Path $RootDir "app_release.json"
$FrontendDir = Join-Path $RootDir "frontend"
$PackageJsonPath = Join-Path $FrontendDir "package.json"
$BuildGradlePath = Join-Path $FrontendDir "android\app\build.gradle"
$DownloadsDir = Join-Path $FrontendDir "public\downloads"
$PublishedApk = Join-Path $DownloadsDir "KarNetra.apk"
$GradleApk = Join-Path $FrontendDir "android\app\build\outputs\apk\debug\app-debug.apk"

# Resolve next version_code automatically if omitted
$CurrentRelease = if (Test-Path $ReleaseFile) { Get-Content $ReleaseFile -Raw | ConvertFrom-Json } else { $null }
if ($VersionCode -le 0) {
    $PrevCode = if ($CurrentRelease -and $CurrentRelease.version_code) { [int]$CurrentRelease.version_code } else { 1 }
    $VersionCode = $PrevCode + 1
}

# Detect default LAN IPv4 (prefer Wi-Fi/Ethernet over hotspot/virtual adapters) if -ApiBase is omitted
if (-not $ApiBase) {
    $Candidates = Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet' -and $_.IPAddress -notmatch '^(127\.|169\.254\.)' }
    $LanIp = ($Candidates | Where-Object { $_.InterfaceAlias -match '^(Wi-Fi|WLAN|Ethernet)' } | Select-Object -First 1 -ExpandProperty IPAddress)
    if (-not $LanIp) {
        $LanIp = ($Candidates | Select-Object -First 1 -ExpandProperty IPAddress)
    }
    if ($LanIp) {
        $ApiBase = "http://${LanIp}:8000"
    } else {
        $ApiBase = "http://127.0.0.1:8000"
    }
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
Write-Host "==> Releasing KarNetra v$Version (code $VersionCode) | APK Server: $ApiBase" -ForegroundColor Cyan

# 1. Update app_release.json
$NowIso = (Get-Date).ToString("yyyy-MM-ddTHH:mm:sszzz")
$ReleasePayload = @{
    version       = $Version
    version_code  = $VersionCode
    release_notes = $Notes
    apk_url       = "/api/public/download-apk"
    force_update  = [bool]$ForceUpdate
    updated_at    = $NowIso
} | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($ReleaseFile, $ReleasePayload + "`n", $Utf8NoBom)

# 2. Update frontend/package.json version
$PkgJson = Get-Content $PackageJsonPath -Raw
$PkgJson = [regex]::Replace($PkgJson, '"version"\s*:\s*"[^"]+"', "`"version`": `"$Version`"", 1)
[System.IO.File]::WriteAllText($PackageJsonPath, $PkgJson, $Utf8NoBom)

# 3. Update Android versionCode & versionName in build.gradle (same debug.keystore preserves user data on upgrade)
$GradleText = (Get-Content $BuildGradlePath -Raw).TrimStart([char]0xFEFF)
$GradleText = [regex]::Replace($GradleText, 'versionCode\s+\d+', "versionCode $VersionCode", 1)
$GradleText = [regex]::Replace($GradleText, 'versionName\s+"[^"]+"', "versionName `"$Version`"", 1)
[System.IO.File]::WriteAllText($BuildGradlePath, $GradleText, $Utf8NoBom)

# 4. Temporarily remove existing APK from public/downloads so the APK does not bundle itself
if (Test-Path $PublishedApk) {
    Remove-Item -Force $PublishedApk
}

Push-Location $FrontendDir
try {
    # 5. Build Capacitor APK bundle targeting ApiBase & sync Android project
    $env:VITE_API_BASE_URL = $ApiBase
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend APK build failed" }

    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed" }

    Push-Location (Join-Path $FrontendDir "android")
    try {
        $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
        .\gradlew.bat assembleDebug --no-daemon
        if ($LASTEXITCODE -ne 0) { throw "Gradle APK build failed" }
    }
    finally {
        Pop-Location
    }

    # 6. Publish APK into frontend/public/downloads/KarNetra.apk
    New-Item -ItemType Directory -Force -Path $DownloadsDir | Out-Null
    Copy-Item -Force $GradleApk $PublishedApk

    # 7. Rebuild Web/PWA bundle with relative /api paths & embedded download link
    $env:VITE_API_BASE_URL = ""
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend Web/PWA build failed" }
}
finally {
    Pop-Location
}

$SizeMb = [math]::Round((Get-Item $PublishedApk).Length / 1MB, 2)
Write-Host "==> Published KarNetra.apk ($SizeMb MB) at $PublishedApk" -ForegroundColor Green
Write-Host "==> Users with older APKs/PWAs will automatically see the Update prompt for v$Version." -ForegroundColor Green
