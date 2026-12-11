# Store submission checklist

Everything here needs a real build — capture it once the APK from this branch is
installed, then drop the files into `store/assets/`.

## Screenshots (phone, 1080×1920 or larger portrait)

| # | Screen | What to show |
| --- | --- | --- |
| 1 | Check result, high risk | Red verdict banner, risk reasons, so the value is obvious |
| 2 | Check result, clean token | Green/amber card with score ring, MC/vol/1H/ATH strip, 7D tab active |
| 3 | Wallet | Portfolio value, realised/unrealised PnL and the portfolio trend chart |
| 4 | Radar | Armed rules plus the alert log |
| 5 | History / Compare | Either the history list or the compare table with green winners |

Captions (English, ≤60 chars each):

1. "See the bundle and the authorities before you buy"
2. "Market cap, 1h move and distance from ATH"
3. "Track portfolio value on your device"
4. "Watch liquidity, price moves, and RWA spreads"
5. "Compare two tokens row by row"

## Icon & branding

- [ ] 512×512 app icon (PNG, no alpha) — export from `mobile/assets/images/tapcheck-icon.png`
- [ ] 1024×500 feature graphic for the Play Store variant
- [x] Splash already ships in the app config (`assets/images/tapcheck-splash.png`)

## Store metadata

- [ ] Title, short and full description: `store/listing.md`
- [ ] Category: Finance / Utilities
- [ ] Privacy policy URL: https://tapcheck-api.pages.dev/privacy
- [ ] Terms URL: https://tapcheck-api.pages.dev/terms
- [ ] Contact email for review

## Build & release gates (owner: user)

- [ ] `npx expo prebuild` picks up the new plugins (`expo-share-intent`, notifications)
- [ ] Release APK signed, version bumped (`app.json` → `version`, `android.versionCode`)
- [ ] Verified on a Seeker or Android 12+ device: share target appears in Telegram
- [ ] Radar pushes arrive with the app closed (needs WATCH_KV + CRON_SECRET + scheduler)
- [ ] Maestro flows pass: `maestro test .maestro/`

## Known review notes

- The app reads the clipboard to offer a one-tap inspect. Mention it in the store
  privacy section ("clipboard content is read only to detect a Solana address and
  is never uploaded").
- No account system: reviewers can paste any public CA to test.
