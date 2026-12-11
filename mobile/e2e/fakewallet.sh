#!/usr/bin/env bash
# Exercise wallet authorization only. This script does not sign or send a transaction.
set -euo pipefail
cd "$(dirname "$0")/.."

APP=$(node -p "require('./app.json').expo.android.package")
FW=com.solana.mobilewalletadapter.fakewallet
ADB=${ADB:-adb}
snap=$(mktemp)
remote=/sdcard/tapcheck-wallet-e2e.xml
trap 'rm -f "$snap"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

if ! command -v "$ADB" >/dev/null 2>&1; then
  sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
  for candidate in "$sdk/platform-tools/adb" "$sdk/platform-tools/adb.exe"; do
    if [[ -n "$sdk" && -x "$candidate" ]]; then ADB=$candidate; break; fi
  done
fi
command -v "$ADB" >/dev/null 2>&1 || fail 'ADB unavailable; set ADB or ANDROID_HOME.'
[[ $("$ADB" get-state 2>/dev/null) == device ]] || fail 'Connect exactly one booted target or select it with ANDROID_SERIAL.'
for package in "$APP" "$FW"; do
  "$ADB" shell pm path "$package" | grep -q '^package:' || fail "$package is not installed."
done

snapshot() {
  "$ADB" shell uiautomator dump "$remote" >/dev/null 2>&1 &&
    "$ADB" shell cat "$remote" | tr '<' '\n' > "$snap"
}

resource() {
  printf 'resource-id="([^" ]*[:/]id/)?%s"' "$1"
}

wait_for() {
  local pattern=$1 end=$((SECONDS + ${2:-25}))
  while (( SECONDS < end )); do
    if snapshot && grep -Eq -- "$pattern" "$snap"; then return 0; fi
    sleep 1
  done
  return 1
}

wait_id() { wait_for "$(resource "$1")" "${2:-25}"; }

tap() {
  local node coordinates x1 y1 x2 y2
  node=$(grep -m 1 -E -- "$1" "$snap") || return 1
  coordinates=$(sed -n 's/.*bounds="\[\([0-9]*\),\([0-9]*\)\]\[\([0-9]*\),\([0-9]*\)\]".*/\1 \2 \3 \4/p' <<< "$node")
  [[ -n "$coordinates" ]] || return 1
  read -r x1 y1 x2 y2 <<< "$coordinates"
  "$ADB" shell input tap "$(( (x1 + x2) / 2 ))" "$(( (y1 + y2) / 2 ))"
}

tap_id() { tap "$(resource "$1")"; }

choose_wallet_action() {
  wait_id wallet-connect && tap_id wallet-connect || fail 'Connect action not available.'
  local button="resource-id=\"$FW:id/$1\""
  wait_for "$button" && tap "$button" || fail "Fake Wallet did not show $1. Check the chooser, app lock, and supported network."
}

"$ADB" shell am start -n "$APP/.MainActivity" >/dev/null
wait_id tab-wallet && tap_id tab-wallet || fail 'TapCheck Wallet tab is not visible.'
# If a previous authorization exists, remove it before testing transitions.
wait_for "$(resource wallet-connect)|$(resource wallet-disconnect)" || fail 'Wallet screen did not load.'
if grep -Eq "$(resource wallet-disconnect)" "$snap"; then
  tap_id wallet-disconnect || fail 'Cannot clear prior authorization.'
fi
wait_id wallet-connect || fail 'Cannot establish disconnected baseline.'

choose_wallet_action btn_decline
# The SDK may present its own error overlay before TapCheck can be read.
wait_for "$(resource wallet-action-error)|text=\"Close\"" || fail 'Declined approval produced no feedback.'
if ! grep -Eq "$(resource wallet-action-error)" "$snap"; then
  tap 'text="Close"' || fail 'Could not close SDK error overlay.'
fi
wait_id wallet-action-error || fail 'TapCheck did not show the declined request.'
if grep -Eq "$(resource wallet-disconnect)" "$snap"; then fail 'Declined request left a connected account.'; fi
printf 'PASS: declined authorization shows an error and leaves the wallet disconnected.\n'

choose_wallet_action btn_authorize
wait_id wallet-disconnect || fail 'Approving did not connect a wallet.'
if grep -Eq "$(resource wallet-action-error)" "$snap"; then fail 'A stale connection error remains.'; fi
printf 'PASS: approval connects and clears the prior error.\n'

tap_id wallet-disconnect && wait_id wallet-connect || fail 'Disconnect did not clear the session.'
choose_wallet_action btn_authorize
wait_id wallet-disconnect || fail 'Re-approval did not reconnect.'
printf 'PASS: disconnect and reconnect. No transaction was sent.\n'
