# TapCheck — Solana Seeker Pre-Trade Safety, RWA Fair-Price Spread & Wallet PnL Sentinel

Built from scratch for **Long Tail: A Solana Hackathon (Seeker Mobile Apps Track)** by CoinGecko API, Superteam, and Solana Mobile.

> **Data Attribution:** Market, onchain pool, holder, RWA, wallet PnL, and AI insight data are powered by the [CoinGecko API](https://www.coingecko.com). All risk scores, spread labels, and verdicts are computed by TapCheck's deterministic model and are not official CoinGecko ratings.

---

## Why TapCheck

Mobile Solana users do not have browser security extensions like desktop traders, and generic wallet UIs do not warn when a tokenized stock on Solana is trading at a +3% weekend premium over its real-world reference price or when a long-tail pool has active mint/freeze authority and concentrated holders.

TapCheck is a native Android app scaffolded from Solana Mobile's official `expo-kit-minimal` template (`Seeker Connect` + `Mobile Wallet Adapter`) backed by a lightweight proxy so **no CoinGecko API key is ever bundled inside the APK**.

### Core Screens (Single-Phone Workflow)
1. **Instant Check (2-Mode Engine):**
   - **Clipboard Auto-Detect, Ticker Search & Deep-Link URL Handling (`ACTION_VIEW`):** Copy or share any Solana mint/pool CA, a DexScreener, Pump.fun, Solscan, GMGN, Photon, Jupiter or Birdeye link, ticker (`NVDAx`, `BONK`), or `.skr` domain on your phone and inspect in one tap. A pasted wallet address or `.skr` name opens straight in the Wallet tab.
   - **Long-Tail Safety & GMGN-Style Memecoin Intel Mode:** Evaluates `mint_authority`, `freeze_authority`, `gt_score`, pool age, liquidity depth, non-LP top-10 holder concentration, developer wallet holding %, **same-block multi-wallet buy bursts**, **equal-balance holder clusters**, and **Smart Wallets (Top Traders PnL)** — triggering native Android **Haptic Error Feedback** on `HIGH_RISK` or `BUNDLE SIGNAL: HIGH`, with 1-tap wallet inspection.
   - **RWA / Tokenized Stock Fair-Price Mode:** Automatically detects verified CoinGecko RWA & issuer-managed assets (blocking unverified ticker-spoofed scam tokens while avoiding false-positive rug warnings on regulated authorities) and displays a **Fair-Price Spread Meter** (`Solana Pool Price` vs `Market Reference Price`).
   - **Read-only on Mainnet:** Check analyzes public Solana data without swapping or signing transactions.
   - **Swap hand-off:** after a check, **Swap** opens the user's own wallet to buy the token: **Backpack** opens with SOL → token already filled in (`backpack://ul/v1/wallet/swap?from=<mint>&to=<mint>`, verified on a Seeker), **Seed Vault Wallet** opens with the contract copied for its token search (it registers no swap link, only Solana Pay and MWA), and **Jupiter** on the web is the fallback. TapCheck never builds or signs the swap; HIGH RISK and unsellable tokens require an explicit confirmation first.
2. **Wallet Sentinel & Real PnL:**
   - Authorizes access to a public Mainnet address via **Seeker Connect / Mobile Wallet Adapter**. No transaction signature is requested.
   - Displays `.skr` domain identity, onchain **Seeker Genesis Token (SGT)** verification badge, **SKR** token balance, Solana portfolio value, **Realised/Unrealised PnL**, and **CoinGecko AI Insights**.
   - Hides unpriced holdings by default. Reveal them with **Hide unpriced tokens**; these rows show **No price**, not a zero-dollar valuation. A sample wallet is available for read-only previews.
3. **Radar & Live Watchlist:**
   - Watchlist rules persisted on-device: up to 5 watchers for standard wallets, 25 for SGT Verified Seeker owners.
   - Evaluates LP-drop %, RWA fair-spread targets, and price triggers via the backend proxy with haptic alert feedback.
   - **App open:** a foreground sweep runs every 5 minutes and whenever the app returns to the foreground, firing local notifications.
   - **App closed:** the app registers its Expo push token and rules with the backend (Cloudflare KV). A separate Cloudflare cron Worker (`backend/radar-scheduler/`, `*/5 * * * *`) triggers `/api/watch/scan`, which sends push alerts through Expo Push / FCM V1 with a 30-minute cooldown per rule. No Android background task (WorkManager) is used, so the release APK has no background-job crash surface.

---

## How Coingecko API is used

All CoinGecko calls run exclusively through `backend/` (`x-cg-pro-api-key` stored in server `.env`, never shipped in the APK) with per-endpoint TTL caching and `Promise.allSettled` resilience:

- **Token Security & Metadata:** `GET /onchain/networks/solana/tokens/{address}/info` (`gt_score`, `mint_authority`, `freeze_authority`, metadata)
- **Pool Liquidity, Age & Price:** `GET /onchain/networks/solana/tokens/{address}/pools`, `GET /onchain/networks/solana/pools/{address}` (pool-to-mint fallback), and `GET /onchain/search/pools?network=solana` (ticker search)
- **Holder Concentration & Cluster Detection:** `GET /onchain/networks/solana/tokens/{address}/top_holders`
- **Smart-Money Top Traders PnL:** `GET /onchain/networks/solana/tokens/{address}/top_traders`
- **Same-Block Buy Burst & Buy/Sell Tape:** `GET /onchain/networks/solana/tokens/{address}/trades`
- **Trending Memecoin Discovery:** `GET /onchain/networks/solana/trending_pools`
- **24H Price Trend:** `GET /onchain/networks/solana/tokens/{address}/ohlcv/hour`
- **Tokenized Stocks & RWA Reference Prices:** `GET /rwas/markets` (matched against Solana pool prices to compute Fair-Price Spread)
- **Vetted Long-Tail Discovery:** `GET /onchain/pools/megafilter?networks=solana&checks=good_gt_score`
- **Wallet Holdings & Realised/Unrealised PnL:** `GET /onchain/wallets/{address}/balances?networks=solana` and `GET /onchain/wallets/{address}/pnl?networks=solana`
- **Market Catalysts:** `GET /insights`

---

## How Solana Mobile is used

- **Official Template:** Scaffolded with `npx solana-mobile@latest create mobile --template expo-kit-minimal` (native Android, no web wrapper / PWA / webshell).
- **Seeker Connect & Mobile Wallet Adapter:** Powered by `@solana-mobile/seeker-connect-react-native`, `@wallet-ui/react-native-kit`, and `@solana/kit`. The app never builds, signs, or sends a transaction: MWA authorization only exposes the public Mainnet address, so no SOL balance is needed.
- **Seeker-Specific Integrations:**
  - **Seeker Genesis Token (SGT):** Backend verifies Token-2022 group membership (`GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) to raise the Radar limit from 5 to 25 watchers and display the `SGT Verified` badge.
  - **SKR Token:** Reads onchain `SKR` balance (`SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`) and includes 1-tap inspect preset.
  - **`.skr` Domains:** Resolves `.skr` handles to wallet addresses and displays primary `.skr` identity.
- **Solana dApp Store Readiness:** Includes `mobile/eas.json` (`dapp-store` release APK profile) and hosted `/privacy` and `/terms` routes on the backend proxy.

---

## Setup & Running Locally

### 1. Backend Proxy on Cloudflare Workers (`backend/`)
```bash
cd backend
cp .dev.vars.example .dev.vars
# Add your CoinGecko Analyst/Pro API key to COINGECKO_API_KEY in .dev.vars (gitignored)
npm install
npm run build
npm test
npm run dev
```
The local Worker listens on `http://localhost:3001` (`GET /health`, `GET /privacy`, `GET /terms`).

#### Deploy Backend to Cloudflare Pages (`*.pages.dev`, Free Tier, 0ms cold start)
```bash
cd backend
npx wrangler login
npx wrangler pages project create tapcheck-api --production-branch main
npx wrangler pages secret put COINGECKO_API_KEY --project-name tapcheck-api
npm run deploy
```
Copy the resulting `https://tapcheck-api.pages.dev` URL into `mobile/.env` as `EXPO_PUBLIC_API_URL`.

### 2. Mobile App (`mobile/`)
```bash
cd mobile
cp .env.example .env
# For local Android device / emulator testing:
adb reverse tcp:3001 tcp:3001
npm install
npx tsc --noEmit
npm test
```

### 3. Building Signed Release APK for Solana dApp Store (EAS Cloud Build)
```bash
cd mobile
# Set EXPO_PUBLIC_API_URL to your deployed HTTPS backend proxy URL
eas build --platform android --profile dapp-store
```
Install the resulting APK on a Seeker device or Android emulator with [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases).

---

## Try it

- **APK:** [GitHub Releases](https://github.com/yuzuru99/tapcheck/releases/latest) — install on a Seeker or any Android device, then connect with the Seeker wallet or [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases). An empty wallet works; a sample wallet preview is built in.
- **Public API:** [`https://tapcheck-api.pages.dev/health`](https://tapcheck-api.pages.dev/health) · [privacy](https://tapcheck-api.pages.dev/privacy) · [terms](https://tapcheck-api.pages.dev/terms)
- **Demo video:** _link added at submission_
