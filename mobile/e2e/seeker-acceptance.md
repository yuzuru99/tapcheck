# TapCheck Seeker acceptance and Fake Wallet smoke test

Expo web and Vitest do not verify Mobile Wallet Adapter authorization. Use a physical Seeker with the same signed APK you intend to submit for the final acceptance check.

## Seeker acceptance

1. Install the current release APK, unlock Seeker Wallet, and verify the TapCheck header says **MAINNET**.
2. Open **Wallet**, tap **Connect Seeker wallet**, and decline. Verify TapCheck reports the failure and stays disconnected. Dismiss the SDK dialog first if necessary.
3. Connect again and approve the read-only wallet connection. Verify the account appears and **Disconnect wallet** is available. Disconnect and reconnect once. There should be no transaction signature or swap action in Wallet or Check; if any transaction prompt appears, cancel it and treat the run as a failure.
4. Open **Holdings**. **Hide unpriced tokens** should be on by default. If there are hidden rows, turn it off and confirm those rows show **No price** and identify unknown tokens by mint when available. The wallet total should not change when toggling the list filter.
5. In Radar, check that delivery status distinguishes foreground scans from closed-app push. Test Telegram's share handoff separately.

Record the APK version and which steps passed. The authorization harness does not check push or sharing.

## Emulator authorization regression

Use Bash, a booted Android emulator, the current TapCheck APK already installed, and [Solana Mobile Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases). Set `ANDROID_SERIAL` to select the target if multiple devices are connected. Set `ADB` to the full path if ADB is not on `PATH`. For a development-client build, leave Expo running. Unlock Fake Wallet and use a version that supports Mainnet authorization; no SOL is needed to connect.

```bash
bash ./e2e/fakewallet.sh
```

The script uses current TapCheck resource IDs to open Wallet, decline and approve authorization, then disconnect and reconnect. It does not install an APK or send a transaction. If Android opens a wallet chooser, select Fake Wallet. If a selector fails, inspect the device's UI tree using `adb shell uiautomator dump /sdcard/ui.xml` and `adb shell cat /sdcard/ui.xml`.
