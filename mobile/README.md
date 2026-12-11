# TapCheck — Android app

Native Android app for the Solana Seeker (Expo SDK 58, package `com.tapcheck.seeker`), scaffolded from Solana Mobile's `expo-kit-minimal` template. See the [root README](../README.md) for what TapCheck does and how CoinGecko and Solana Mobile are used.

The app is **read-only on Solana Mainnet**. Seeker Connect / Mobile Wallet Adapter is used only to authorize a public address; the app never builds, signs or sends a transaction. All market data comes through the TapCheck API proxy (`EXPO_PUBLIC_API_URL`), so no CoinGecko key is bundled in the APK.

## Layout

| Path                 | What it holds                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`               | expo-router screens: `index.tsx` (Check / Wallet / Radar tabs), `history`, `compare`, `about`, `+native-intent` (share and deep links → `/?q=<CA>`) |
| `features/tapcheck/` | Check console, Wallet Sentinel, Radar tab, SGT watcher quota (5 standard, 25 with Seeker Genesis Token)                                             |
| `features/network/`  | Cluster provider from the template, pinned to Mainnet                                                                                               |
| `services/`          | API client, inspect cache, history, compare, Radar rules and foreground sweep, push registration, i18n, telemetry                                   |
| `components/`        | Seeker wallet provider and UI kit (`components/ui/`)                                                                                                |
| `e2e/`, `.maestro/`  | Fake Wallet authorization regression and Maestro UI flows                                                                                           |

## Develop

```bash
cp .env.example .env          # localhost:3001 via `adb reverse`; production is https://tapcheck-api.pages.dev
npm install
npx tsc --noEmit
npm test                      # Vitest, wallet transport mocked
npm run lint:check
npm run format:check
```

## Build the release APK

```bash
npx eas-cli build --platform android --profile dapp-store
adb install -r tapcheck-release.apk
```

Closed-app Radar push needs `google-services.json` (EAS file env `GOOGLE_SERVICES_JSON`) and an FCM V1 credential in EAS; without them the build still succeeds and Radar runs while the app is open. See [`radar-push-setup.md`](../radar-push-setup.md). Never commit either file: both are gitignored and CI fails if a service-account key is tracked.

## Device tests

- `npm run e2e` — drives the Wallet tab against [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases): a declined authorization shows an error and stays disconnected; an approved one connects. No transaction is signed.
- `maestro test .maestro/` — inspect, history and compare flows.
- [`e2e/seeker-acceptance.md`](e2e/seeker-acceptance.md) — manual checklist on a real Seeker.
