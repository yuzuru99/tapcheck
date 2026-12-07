# TapCheck — Audit Fitur & Gap (per 7 Des 2026)

Hasil baca kode langsung, bukan asumsi. Nomor baris = lokasi bukti.

## P0 — bikin klaim jebol / submit gagal

| # | Gap | Bukti | Kenapa penting | Effort |
|---|-----|-------|----------------|--------|
| 1 | **Radar tidak pernah jalan sendiri.** Cuma tombol "Scan now" manual. Tidak ada `expo-notifications` / `expo-background-task` di deps. | `mobile/features/tapcheck/radar-tab.tsx:31` (`handleScanNow` dipanggil dari tombol/refreshNonce saja) | Layar bernama "Radar" tanpa auto-check = tabel manual. Juri akan tanya "notifikasinya mana?" | L (1–2 hari: notifications + background task + izin + dedupe) |
| 2 | **"1-Tap Swap via Jupiter" bukan swap.** Yang terjadi: buka `jup.ag/swap/SOL-…` di browser. Tidak ada quote, tidak ada sign, tidak ada tx. | `check-tab.tsx:372-377` | Label tombol menjanjikan sesuatu yang tidak ada. Fix murah: ganti label jadi "Open in Jupiter". Fix benar: Jupiter Quote API + `/swap` tx → sign via MWA. | S (rename) / L (swap nyata) |
| 3 | **Rate limit praktis tidak berlaku.** Bucket in-memory per-isolate, padahal Cloudflare Workers spin banyak isolate & mati kapan saja. | `backend/src/worker.ts:70-103` | Satu-satunya proteksi API key CoinGecko. Juri backend bisa lihat ini. | S (KV / Durable Object / Cloudflare Rate Limiting binding) |
| 4 | **Belum ada artefak submit:** repo git, APK, screenshot, video demo, LICENSE root, `.github/`. | `ls` root: hanya `.gitignore backend mobile README.md` | Tanpa ini hadiah tidak bisa diklaim. | M (1 hari termasuk build EAS) |

## P1 — fitur yang bikin app terasa utuh

| # | Gap | Bukti / kondisi sekarang |
|---|-----|--------------------------|
| 5 | **Tidak ada Settings/About.** Atribusi CoinGecko, link `/privacy` + `/terms`, toggle network, clear cache, versi app, logout wallet — belum ada tempatnya. | Hanya ada header Home + Refresh (`app/index.tsx:84-91`) |
| 6 | **Tidak ada onboarding/explainer.** Istilah `GT score`, `long-tail`, `spread`, `SGT` muncul tanpa definisi. | Cek langsung: tidak ada layar first-run |
| 7 | **Radar hanya add/remove, threshold fixed.** Tidak bisa edit rule, tidak bisa custom threshold (mis. LP drop 8%, bukan 20%). | `PRESETS` hardcoded (`check-tab.tsx:51`), `handleQuickAlert` |
| 8 | **Tidak ada alert log.** Hasil scan hidup di state memori; tutup app = hilang. Tidak ada riwayat "kapan trigger apa". | `radar-tab.tsx:28` (`results` state) |
| 9 | **Tanpa offline cache.** Kategori (discover) dan hasil inspect terakhir di-fetch ulang tiap launch; offline = error card. | `AsyncStorage` hanya dipakai untuk history + rules (`services/history-store.ts`, `services/watchlist-store.ts`); discover tidak di-cache |
| 10 | **Tidak ada Share.** Tidak bisa share kartu hasil inspect / link token ke orang lain. | `grep Share` di `app/ components/ features/` = 0 hasil |
| 11 | **Deep link host kurang.** Hanya `dexscreener.com/solana/`, `pump.fun/coin/`, `solscan.io/token/`. Link `jup.ag`, `birdeye.so`, `phantom.app` tidak ditangkap. | `app.json` → `intentFilters` |
| 12 | **Tidak ada watchlist token** (non-alert). "Recent" = 6 item terakhir dari inspect, bukan daftar pantauan. | `history-store.ts` limit 6 |

## P2 — nilai tambah / poles (setelah P0–P1)

| # | Gap | Catatan |
|---|-----|---------|
| 13 | i18n ID/EN | App-nya Inggris semua; audiens & juri lokal Indonesia |
| 14 | SGT perks tidak kelihatan | Benefit sekarang cuma "radar unlimited" yang tak terlihat bedanya. Tambah badge profil + limit numbers di UI |
| 15 | Observability | Tidak ada Sentry/analytics, tidak ada uptime monitor, tidak ada status di README |
| 16 | CI + test | `.github/` belum ada; test = 1 file (`services/tapcheck-api.test.ts`) + `test/test-utils.tsx`. Tidak ada component test |
| 17 | Brand asset | `assets/images/*` tanggal 2 Des, masih ada `react-logo.png`, `partial-react-logo.png` → ikon app kemungkinan masih template |
| 18 | Compare mode | Dua token berdampingan (spread vs safety) — bagus buat video demo |
| 19 | Metadata project | `mobile/package.json` masih `"displayName": "Expo Kit Minimal example"` + description template |

## Yang sudah bagus — jangan diutak-atik

- Backend memisahkan API key dengan rapi; `/health` mengembalikan `coingeckoConfigured: true` (sudah gw tes live: `ok:true`).
- `riskEngine` 2-mode (RWA fair-price vs long-tail safety) + proteksi spoof ticker — ini diferensiasi utama, pertahankan.
- `bundleAnalyzer` multi-badge (TOP EARNER, ALPHA SNIPER, JITO/MEV, bundle cluster) — isi terkuat app.
- Wallet tab sudah menampilkan `riskTag` per holding + pull-to-refresh + PnL realised/unrealised.
- Haptics sudah dipakai konsisten (error pulse di HIGH RISK).
- Devnet memo proof = jalur demo tanpa modal. Bagus untuk juri.

## Urutan eksekusi yang gw sarankan

1. **P0-4** (submit artefak) — mekanis, bisa paralel dengan apa pun.
2. **P0-1** (Radar auto + notifikasi) — satu-satunya fitur yang kalau dibereskan langsung mengubah demo.
3. **P0-2** (rename tombol) — 5 menit, menghapus klaim palsu.
4. **P0-3** (rate limit KV) — setengah hari.
5. **P1-5, P1-10, P1-9** (Settings, Share, cache) — murah, kelihatan profesional.
6. Sisanya P1/P2 setelah submit.
