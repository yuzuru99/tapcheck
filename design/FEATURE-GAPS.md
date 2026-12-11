# TapCheck — Audit Fitur & Gap

Audit pertama 7 Des 2026, status diperbarui 11 Des 2026 dengan cek ulang ke kode (bukan asumsi).

## P0 — klaim & syarat submit

| # | Gap (7 Des) | Status 11 Des | Bukti sekarang |
|---|-------------|---------------|----------------|
| 1 | Radar cuma tombol "Scan now" manual, tanpa notifikasi | **Selesai** | Sweep foreground tiap 5 menit + saat app aktif lagi (`mobile/services/radar-task.ts`), notifikasi lokal (`radar-notifications.ts`), push saat app tertutup lewat cron Worker `backend/radar-scheduler/` → `/api/watch/scan` (cooldown 30 menit per rule). Tanpa WorkManager. |
| 2 | Tombol "1-Tap Swap via Jupiter" bukan swap | **Selesai** | Label swap sudah tidak ada. App sepenuhnya read-only: wallet provider tidak lagi punya fungsi sign/send (dijaga test `components/seeker-wallet-provider.test.ts`), demo signing template dan `@solana-program/memo` dihapus. |
| 3 | Rate limit hanya in-memory per isolate | **Sebagian** | Limiter 3 tingkat sudah ada (`RATE_LIMITER` → `RATE_LIMIT_KV` → in-memory, `backend/src/worker.ts`), tapi kedua binding masih dikomentari di `wrangler.toml`, jadi produksi masih jalan di tingkat in-memory. Cache TTL per endpoint tetap menahan pemakaian kuota CoinGecko. Untuk mengaktifkan: buat KV `TAPCHECK_RATE_LIMIT` dan bind sebagai `RATE_LIMIT_KV` (perhatikan kuota tulis KV gratis 1.000/hari). |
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
| 11 | Deep link host kurang | Sebagian | Ditangkap: dexscreener, pump.fun, solscan, gmgn.ai, photon. Belum: jup.ag, birdeye.so (parser backend sudah paham link jup.ag) |
| 12 | Tidak ada watchlist token non-alert | Terbuka | History + Compare menggantikan sebagian |

## P2 — poles

| # | Gap | Status | Catatan |
|---|-----|--------|---------|
| 13 | i18n ID/EN | **Selesai** | `services/i18n.ts` (`id` / `en`) |
| 14 | Benefit SGT tidak kelihatan | **Selesai** | Kuota 5 vs 25 watcher dengan progress bar "X of Y watchers" di Radar, badge SGT di Wallet |
| 15 | Observability | Sebagian | Error report ringan ke `/api/telemetry` (tanpa ID user). Belum ada uptime monitor |
| 16 | CI + test | **Selesai** | CI backend + mobile + secrets guard. Backend 73 test + scheduler 2, mobile 56 test (Vitest) + Maestro + Fake Wallet e2e |
| 17 | Aset masih template | **Selesai** | Ikon/splash `tapcheck-*.png`; aset React/Expo template dihapus |
| 18 | Compare mode | **Selesai** | `app/compare.tsx` |
| 19 | Metadata project template | **Selesai** | `displayName: TapCheck` + deskripsi proyek di `mobile/package.json` |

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
4. Opsional: aktifkan `RATE_LIMIT_KV` (P0-3).
