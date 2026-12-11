# Activate TapCheck Radar push alerts

Closed-app alerts are checked by a Cloudflare cron Worker and delivered by Expo Push through Firebase Cloud Messaging (FCM). The phone does not run a local timer after the app closes. The repo ships the integration, but delivery is not enabled merely by merging the code.

## 1. Configure Android and Expo

- In Firebase, use the Android app registered for the exact application ID `com.tapcheck.seeker`. Download its **Android client** `google-services.json`. For local Android builds place it in `mobile/google-services.json` (ignored by Git). For EAS cloud builds, upload it to the EAS **production** environment as a **file** variable named `GOOGLE_SERVICES_JSON`. The dynamic Expo config checks the package and sets `android.googleServicesFile`. A build without that file still works, but is foreground-only.
- Separately, configure the same Firebase project's **FCM V1 service-account credential** in EAS Android credentials for the current TapCheck EAS project. This is a private server credential, not the client JSON. Do not paste it in chat, commit it, or include it in the APK. See [Expo FCM V1 setup](https://docs.expo.dev/push-notifications/fcm-credentials/).
- Build a fresh APK with the configured `dapp-store` profile and the same application ID and trusted signing key. Reinstall from the authorized release channel. A previously installed APK will not pick up Firebase build changes.

## 2. Configure Cloudflare

1. TapCheck Pages uses `backend/wrangler.toml` as its configuration source, so **Add** in the Cloudflare Bindings dashboard may be disabled. From `backend/`, run `npx wrangler kv namespace list` and copy the ID of `tapcheck-watch`. If it does not exist, create it once with `npx wrangler kv namespace create tapcheck-watch` and copy the ID it prints. Append this block to `backend/wrangler.toml`, replacing the placeholder with the actual namespace ID. Keep the existing CoinGecko credential in place.

   ```toml
   [[kv_namespaces]]
   binding = "WATCH_KV"
   id = "REPLACE_WITH_TAPCHECK_WATCH_NAMESPACE_ID"
   ```
2. Set `CRON_SECRET` as a secret on Pages and on the separate `tapcheck-radar-scheduler` Worker, using the same strong random value on both. Do not put it in Wrangler vars or in mobile config. If enhanced push security is enabled in Expo, also set `EXPO_ACCESS_TOKEN` as a **Pages secret**.
3. From `backend/`, run `npm run build` and `npm test`, then deploy the Pages project after approval. From the same directory, deploy the scheduler with `npx wrangler deploy --config radar-scheduler/wrangler.toml` and set its secret with `npx wrangler secret put CRON_SECRET --config radar-scheduler/wrangler.toml` if it has not already been set. A newly deployed scheduler will fail until the secret is present. Set secrets through Wrangler prompts or the account dashboard, never on the command line as literal values.
4. The scheduler calls the Pages scan route over HTTPS every five minutes. Tail it from `backend/` with `npx wrangler tail --config radar-scheduler/wrangler.toml`. `evaluated` counts rules with usable inputs and `unavailable` counts rules skipped for missing inputs. `triggered` counts evaluated rules that met their threshold, including those in `suppressedByCooldown`. `poolLookupFailures` counts failed pool lookups by mint; `rwaMarketLookupFailed` flags an upstream failure for the RWA market list. Ambiguous or unmatched RWA references count as unavailable. `pushed` and `rejected` (in the scan response and the scheduler log) count Expo push tickets, not device deliveries; `unregistered` counts tokens Expo reported as `DeviceNotRegistered` (they are removed). `mints`/`scannedMints`/`deferred` show the rotation when more than 30 mints are watched. The scan does not log push tokens. Changes can take time to propagate. See [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

## 3. Verify on a physical device

1. Open Radar in the updated Android APK, add a watcher, grant notification permission, and check that Radar says the watcher is registered. A registered watcher does not prove that the scheduler is deployed or that the device received anything.
2. Ensure a test rule actually meets its threshold. Background the app or swipe it out of Recents, then wait for the scheduled scan. Do **not** use Android's **Force stop** as the acceptance test; Android can suppress push to a force-stopped app until it is opened again.
3. Verify a notification arrives in the `radar-alerts` channel. The same accepted rule is suppressed by the server for 30 minutes. A rejected ticket does not start a cooldown. Expo acceptance is not proof of delivery; inspect the device notification settings and Expo/FCM delivery diagnostics if no notification arrives.

## Local checks

From `backend/`, use `npm run build`, `npm test`, and `node --test radar-scheduler/worker.test.mjs`. From `mobile/`, run `npx tsc --noEmit`, `npm test`, and `npm run lint:check`. These cover registration, cron requests, Expo ticket handling, and server cooldown with simulated services; they do not activate or prove live FCM delivery.
