#!/usr/bin/env bash
# TapCheck build entry point. Run from anywhere:
#   ./build.sh verify           tsc + unit tests, both packages (no network)
#   ./build.sh backend          typecheck, build and deploy the Pages function
#   ./build.sh apk              prebuild + EAS APK (preview profile)
#   ./build.sh apk dapp-store   prebuild + EAS APK for the dApp Store profile
#   ./build.sh apk local        prebuild + local release build via Gradle
#   ./build.sh all              verify -> backend deploy -> APK
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
MOBILE="$ROOT/mobile"

say() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*" >&2; exit 1; }

step_verify() {
  say "backend: tsc"
  (cd "$BACKEND" && npm run build)
  say "backend: tests"
  (cd "$BACKEND" && npm test)
  say "mobile: tsc"
  (cd "$MOBILE" && npx tsc --noEmit)
  say "mobile: tests"
  (cd "$MOBILE" && npx vitest run)
  say "verify OK"
}

step_backend() {
  say "backend: build"
  (cd "$BACKEND" && npm run build)

  say "backend: wrangler auth check"
  if ! (cd "$BACKEND" && npx wrangler whoami >/dev/null 2>&1); then
    die "wrangler not authenticated. Run: cd backend && npx wrangler login"
  fi

  say "backend: deploy to Pages project tapcheck-api"
  (cd "$BACKEND" && npm run deploy)

  say "runtime config to confirm in Cloudflare (not part of the build):"
  echo "  • KV namespace WATCH_KV bound to the Pages project"
  echo "  • secret CRON_SECRET set (wrangler pages secret put CRON_SECRET)"
  echo "  • external scheduler POSTs /api/watch/scan every 5 min with x-cron-secret"
}

step_apk() {
  local profile="${1:-preview}"
  say "mobile: prebuild (android/)"
  (cd "$MOBILE" && npx expo prebuild -p android --clean)

  if [ "$profile" = "local" ]; then
    say "mobile: local release build (Gradle)"
    (cd "$MOBILE/android" && ./gradlew assembleRelease)
    echo "APK: $MOBILE/android/app/build/outputs/apk/release/app-release.apk"
    return
  fi

  say "mobile: EAS build, profile $profile"
  (cd "$MOBILE" && npx eas-cli build -p android --profile "$profile")
}

case "${1:-}" in
  verify) step_verify ;;
  backend) step_backend ;;
  apk) shift; step_apk "${1:-preview}" ;;
  all) step_verify; step_backend; step_apk "${2:-preview}" ;;
  *)
    grep '^# ' "${BASH_SOURCE[0]}" | head -6 | sed 's/^# //'
    exit 1
    ;;
esac
