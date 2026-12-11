# TapCheck — Audit Fitur & Gap

Audit pertama 7 Des 2026, status diperbarui 11 Des 2026 dengan cek ulang ke kode (bukan asumsi).

## P0 — klaim & syarat submit

| # | Gap (7 Des) | Status 11 Des | Bukti sekarang |
|---|-------------|---------------|----------------|
| 1 | Radar cuma tombol "Scan now" manual, tanpa notifikasi | **Selesai** | Sweep foreground tiap 5 menit + saat app aktif lagi (`mobile/services/radar-task.ts`), notifikasi lokal (`radar-notifications.ts`), push saat app tertutup lewat cron Worker `backend/radar-scheduler/` → `/api/watch/scan` (cooldown 30 menit per rule). Tanpa WorkManager. |
| 2 | Tombol "1-Tap Swap via Jupiter" bukan swap | **Selesai** | Label swap sudah tidak ada. App sepenuhnya read-only: wallet provider tidak lagi punya fungsi sign/send (dijaga test `components/seeker-wallet-provider.test.ts`), demo signing template dan `@solana-program/memo` dihapus. |
| 3 | Rate limit hanya in-memory per isolate | **Selesai** | Durable Object global di Worker `tapcheck-rate-limiter` (Pages tidak bisa mendefinisikan DO sendiri), 120 req/menit per IP, tanpa tulis KV, fail-open ke limiter per-isolate. Diverifikasi di workerd: 120 lolos, ke-121+ dapat 429 + `Retry-After` |
| 4 | Belum ada repo, APK, LICENSE, CI, screenshot, video | **Sebagian** | Repo git, `LICENSE`, CI (`.github/workflows/ci.yml` + secrets guard) dan APK EAS sudah ada. Sisa: push repo publik, GitHub Release APK, video demo, screenshot. |

## P1 — fitur yang bikin app terasa utuh

| # | Gap | Status | Catatan |
|---|-----|--------|---------|
| 5 | Tidak ada Settings/About | **Selesai** | `app/about.tsx`: atribusi CoinGecko, link privacy & terms |
| 6 | Tidak ada onboarding/penjelasan istilah | Terbuka | Belum ada layar first-run atau glosarium (GT score, spread, SGT) |
| 7 | Threshold radar fixed | Sebagian | Preset dihitung dari harga saat itu (dip −10%, pump +25%, LP drop 20%), belum bisa diedit manual |
| 8 | Tidak ada alert log | **Selesai** | Log tersimpan di AsyncStorage (`tapcheck.radar.alertlog.v1`), tampil di Radar |
| 9 | Tanpa offline cache | **Selesai** | `services/inspect-cache.ts` menyimpan hasil inspect terakhir per token |
| 10 | Tidak ada Share | **Selesai** | Share hasil inspect (`check-tab.tsx`, `Share.share`) + menerima share dari app lain (`expo-share-intent`) |
| 11 | Deep link host kurang | **Selesai** | Ditangkap: dexscreener, pump.fun, solscan, gmgn.ai, photon, jup.ag/tokens, birdeye.so/token. Alamat wallet / `.skr` yang di-paste di Check langsung dibuka di tab Wallet |
| 12 | Tidak ada watchlist token non-alert | Terbuka | History + Compare menggantikan sebagian |

## P2 — poles

| # | Gap | Status | Catatan |
|---|-----|--------|---------|
| 13 | i18n ID/EN | **Selesai** | `services/i18n.ts` (`id` / `en`) |
| 14 | Benefit SGT tidak kelihatan | **Selesai** | Kuota 5 vs 25 watcher dengan progress bar "X of Y watchers" di Radar, badge SGT di Wallet |
| 15 | Observability | Sebagian | Error report ringan ke `/api/telemetry` (tanpa ID user). Belum ada uptime monitor |
| 16 | CI + test | **Selesai** | CI backend + mobile + secrets guard. Backend 95 test + scheduler 2 + rate limiter 3, mobile 64 test (Vitest) + Maestro + Fake Wallet e2e |
| 17 | Aset masih template | **Selesai** | Ikon/splash `tapcheck-*.png`; aset React/Expo template dihapus |
| 18 | Compare mode | **Selesai** | `app/compare.tsx` |
| 19 | Metadata project template | **Selesai** | `displayName: TapCheck` + deskripsi proyek di `mobile/package.json` |

## Bug yang ditemukan & diperbaiki 11 Des

| Bug | Dampak | Perbaikan |
|-----|--------|-----------|
| Push Expo memakai `fetch(..., { redirect: 'error' })` di Pages tanpa flag `fetch_redirect_error` | Runtime Cloudflare melempar error → **setiap push alert app-tertutup gagal di produksi** | `redirect: 'manual'` + test regresi; diverifikasi di workerd lokal ke server Expo asli |
| Radar RWA spread memakai pencocokan RWA berbeda dari kartu Check | Rule "RWA spread" tidak pernah bisa bunyi untuk xStock (NVDAx: "reference spread unavailable") | Modul bersama `backend/src/rwaMatch.ts`; diverifikasi data asli: NVDAx radar = kartu (0,69%), TSLAx terpicu |
| Cron scan: satu request Expo per user + fetch per mint tanpa batas | Melewati batas 50 subrequest Cloudflare free di ±30 user | Push dibatch (≤100/request), maks 30 mint per run dengan rotasi |
| Token push dari app yang sudah di-uninstall tidak pernah dihapus | KV dan kuota CoinGecko terbuang selamanya | Hapus saat Expo bilang `DeviceNotRegistered` + TTL registrasi 30 hari |
| Sinkron push tiap app dibuka selalu menulis KV | Kuota tulis KV gratis (1.000/hari) cepat habis | Registrasi yang sama tidak ditulis ulang (refresh TTL tiap 3 hari) |
| Wallet >40 token dipotong sebelum diurutkan | Holding bernilai besar bisa hilang dari daftar | Urutkan nilai dulu, baru ambil 40 teratas |
| Error 404/400 di Check dianggap offline | Muncul hasil cache lama berlabel "offline" | Hanya error jaringan/5xx yang memakai cache |
| Request API tanpa timeout | Spinner bisa berputar selamanya di sinyal jelek | Timeout 30 detik |
| Sweep radar meminta izin notifikasi | Dialog izin muncul tiba-tiba | Sweep hanya cek izin; meminta izin tetap lewat tombol di Radar |
| Tap notifikasi radar hanya membuka home | User harus mencari token sendiri | Tap membuka token terkait (cold start & app jalan) |
| Push server tidak masuk alert log, bisa dobel dengan notifikasi lokal | Log tidak lengkap, alert ganda saat app terbuka | Push dicatat ke log + cooldown bersama |
| Permission storage ikut di manifest | Permission tak perlu saat review dApp Store | `READ/WRITE_EXTERNAL_STORAGE` diblokir |
| `scripts/smoke_public_api.py` mengimpor modul `qualia` yang tidak ada + `curl.exe` | Smoke test tidak bisa jalan | Ditulis ulang, stdlib saja, exit code non-zero saat gagal |
| Badge selalu "NO SGT" dan kotak SKR selalu 0 | RPC publicnode menolak `getTokenAccountsByOwner` (indexed) tanpa key; kegagalan dibaca sebagai "tidak punya" → limit Radar 25 untuk pemegang SGT tidak pernah aktif | Backend kirim `sgtStatus: unknown` (bukan false); saldo SKR diambil dari data wallet CoinGecko; HP verifikasi SGT langsung ke RPC publik mainnet (read-only, tanpa key). Diuji dengan SGT asli di mainnet |
| TOKEN PROGRAM kadang N/A | publicnode putus-sambung dari Cloudflare, fallback-nya URL yang sama | Fallback kedua yang beda (Tatum gateway) untuk baca akun |

## Yang sudah bagus — jangan diutak-atik

- Backend memisahkan API key; APK tidak membawa key CoinGecko.
- `riskEngine` 2 mode (RWA fair-price vs long-tail safety) + proteksi spoof ticker — diferensiasi utama.
- `bundleAnalyzer` multi-badge (top earner, sniper, JITO/MEV, cluster) — isi terkuat app.
- Wallet tab: `riskTag` per holding, PnL realised/unrealised, token tanpa harga disembunyikan default dan berlabel "No price".
- Haptics konsisten (error pulse di HIGH RISK).

## Sisa sebelum submit (15 Des)

1. Push repo publik + GitHub Release APK.
2. Video demo ≤3 menit yang menunjukkan wallet flow.
3. Screenshot untuk README / store (`store/checklist.md`).
4. Deploy Worker `tapcheck-rate-limiter` sebelum deploy Pages (lihat DEPLOY.md).
