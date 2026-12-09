# TapCheck build entry point for PowerShell (same modes as build.sh):
#   .\build.ps1 verify            tsc + unit tests, both packages (no network)
#   .\build.ps1 backend           typecheck, build and deploy the Pages function
#   .\build.ps1 apk [profile]     prebuild + EAS APK (preview | dapp-store | local)
#   .\build.ps1 all [profile]     verify -> backend deploy -> APK
param(
  [Parameter(Position = 0)][string]$Mode = 'verify',
  [Parameter(Position = 1)][string]$Profile = 'preview'
)
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root 'backend'
$Mobile = Join-Path $Root 'mobile'

function Say($msg) { Write-Host "`n== $msg" -ForegroundColor Cyan }
function Die($msg) { Write-Host "`n!! $msg" -ForegroundColor Red; exit 1 }
function Run($dir, $cmd) {
  Push-Location $dir
  try { Invoke-Expression $cmd } finally { Pop-Location }
}

function Step-Verify {
  Say 'backend: tsc';          Run $Backend 'npm run build'
  Say 'backend: tests';        Run $Backend 'npm test'
  Say 'mobile: tsc';           Run $Mobile  'npx tsc --noEmit'
  Say 'mobile: tests';         Run $Mobile  'npx vitest run'
  Say 'verify OK'
}

function Step-Backend {
  Say 'backend: build';        Run $Backend 'npm run build'

  Say 'backend: wrangler auth check'
  Push-Location $Backend
  try { npx wrangler whoami *> $null; if ($LASTEXITCODE -ne 0) { throw 'auth' } }
  catch { Pop-Location; Die 'wrangler not authenticated. Run: cd backend; npx wrangler login' }
  Pop-Location

  Say 'backend: deploy to Pages project tapcheck-api'
  Run $Backend 'npm run deploy'

  Say 'runtime config to confirm in Cloudflare (not part of the build):'
  Write-Host '  - KV namespace WATCH_KV bound to the Pages project'
  Write-Host '  - secret CRON_SECRET set (wrangler pages secret put CRON_SECRET)'
  Write-Host '  - external scheduler POSTs /api/watch/scan every 5 min with x-cron-secret'
}

function Step-Apk($profile) {
  Say 'mobile: prebuild (android/)'
  Run $Mobile 'npx expo prebuild -p android --clean'

  if ($profile -eq 'local') {
    Say 'mobile: local release build (Gradle)'
    Run (Join-Path $Mobile 'android') '.\gradlew.bat assembleRelease'
    Write-Host "APK: $Mobile\android\app\build\outputs\apk\release\app-release.apk"
    return
  }

  Say "mobile: EAS build, profile $profile"
  Run $Mobile "npx eas-cli build -p android --profile $profile"
}

switch ($Mode) {
  'verify'  { Step-Verify }
  'backend' { Step-Backend }
  'apk'     { Step-Apk $Profile }
  'all'     { Step-Verify; Step-Backend; Step-Apk $Profile }
  default {
    Write-Host 'Modes: verify | backend | apk [preview|dapp-store|local] | all'
    exit 1
  }
}
