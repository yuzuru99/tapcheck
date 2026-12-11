# Deploy & Build — TapCheck (alur yang sudah dipakai, jangan diubah)

Base: `D:\Hermes-Project\trading\tapcheck` · Project Pages: `tapcheck-api` → https://tapcheck-api.pages.dev

## A. Deploy / update backend ke Cloudflare Pages

*(Kalau project/secret belum ada, 3 baris awal itu sekali saja. Update rutin cukup `npm run deploy`.)*

```powershell
cd D:\Hermes-Project\trading\tapcheck\backend
# sekali di awal (sudah pernah dijalankan):
# npx wrangler login
# npx wrangler pages project create tapcheck-api --production-branch main
# npx wrangler pages secret put COINGECKO_API_KEY --project-name tapcheck-api

npm run build
npm test
npx wrangler deploy --config rate-limiter/wrangler.toml   # rate limiter global; WAJIB sebelum deploy Pages
npm run deploy
```

Verifikasi: https://tapcheck-api.pages.dev/health → `ok: true`, `coingeckoConfigured: true`; cek juga `/privacy` dan `/terms`.

Verifikasi lengkap (Python 3.9+, tanpa dependency):

```powershell
python ..\scripts\smoke_public_api.py
```

Semua baris harus `PASS`. Setelah deploy terbaru, `inspect a wallet` harus `IS_WALLET redirect` dan `radar check` harus `RWA radar ok`.

For closed-app Radar alerts, follow the [Radar push activation runbook](radar-push-setup.md). The standard APK is foreground-only unless Firebase is configured.

## B. Preview UI di browser (sebelum build APK)

```powershell
cd D:\Hermes-Project\trading\tapcheck\mobile
npx expo start --web --clear
```

Buka `http://localhost:8081`.

## C. Build signed release APK (BlueStacks / Seeker / Solana dApp Store)

```powershell
cd D:\Hermes-Project\trading\tapcheck\mobile
npx tsc --noEmit
npm test
npx eas-cli login
npx eas-cli build --platform android --profile dapp-store
```

APK release `arm64-v8a` di-compile di cloud EAS dengan `EXPO_PUBLIC_API_URL=https://tapcheck-api.pages.dev` tertanam. Unduh `.apk` dari link EAS, install ke BlueStacks / HP Android (`adb install nama-file.apk`).

## D. Checklist submit Superteam Earn (sebelum 15 Desember 2026)

1. Push `D:\Hermes-Project\trading\tapcheck` ke public GitHub repo — pastikan `.env` & `.dev.vars` tidak ikut.
2. Upload `.apk` ke GitHub Releases, taruh link download di bagian atas `README.md`.
3. 2–4 screenshot dari APK yang jalan di BlueStacks/Android → masukkan ke `README.md`.
4. Video demo ≤ 3 menit (3 kategori, inspect RWA `NVDAx` + memecoin trending dengan badge GMGN, connect read-only di Mainnet lewat Seeker Connect/MWA) → submit ke listing **Seeker Mobile Apps**.

---

## Catatan perubahan terakhir (tambahan saja — alur A–D di atas tidak berubah)

- (Lama, digantikan 11 Des) `backend/src/worker.ts`: rate limiter 3 tingkat — binding native `RATE_LIMITER` → `RATE_LIMIT_KV` → in-memory.
- Entry deploy tetap: `functions/[[route]].ts` → `handle(app)` dari `src/worker.ts`.
- (Lama) Diuji lokal: 70 request → 60×200 lalu 10×429. Diganti 11 Des, lihat catatan di bawah.
- (Lama) Binding `RATE_LIMITER` tidak tersedia di Pages, dan `RATE_LIMIT_KV` menghabiskan kuota tulis KV; keduanya diganti Durable Object (lihat catatan 11 Des).
- 11 Des: perbaikan backend yang **wajib di-deploy** (`npm run deploy`) — push Expo tidak lagi memakai `redirect: 'error'` (sebelumnya semua push app-tertutup gagal di Cloudflare), radar RWA memakai pencocokan yang sama dengan kartu Check, cron scan dibatch + rotasi mint, registrasi push ber-TTL 30 hari dan dihapus saat `DeviceNotRegistered`, wallet/`.skr` yang di-inspect dijawab `IS_WALLET`. Detail: `design/FEATURE-GAPS.md`.
- 11 Des: rate limiter produksi sekarang global lewat Durable Object di Worker `tapcheck-rate-limiter` (`backend/rate-limiter/`), 120 req/menit per IP (ruang untuk banyak HP di balik satu IP CGNAT operator), tanpa tulis KV. Deploy Worker itu sebelum `npm run deploy`. Diuji di workerd lokal: 125 request dari satu IP → 120×lolos, 5×429 dengan `Retry-After`; IP lain tetap lolos; kalau Worker limiter mati, API tetap jalan (turun ke limiter per-isolate). Rute cron `/api/watch/scan` dikecualikan.
