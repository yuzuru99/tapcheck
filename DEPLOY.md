# Deploy backend TapCheck (tanpa terminal)

Project: `tapcheck-api` → https://tapcheck-api.pages.dev
Build lokal sudah diverifikasi: `npm run build` bersih, 6/6 test lulus, dan rate limiter
diuji di `wrangler pages dev` → **60 request pertama 200, sisanya 429** (sesuai spec 60 req/menit).

## Yang berubah dan ikut ter-deploy

| File | Efek |
|------|------|
| `backend/src/worker.ts` | rate limiter 3 tingkat: binding native → KV → in-memory |
| `backend/wrangler.toml` | dokumentasi binding (`RATE_LIMITER`, `RATE_LIMIT_KV`) |

Entry deploy tidak berubah: `backend/functions/[[route]].ts` → `handle(app)` dari `src/worker.ts`,
jadi kode baru otomatis ikut begitu project di-redeploy.

## Cara A — Dashboard + GitHub (paling aman, tanpa terminal)

1. **Push repo ke GitHub** pakai GitHub Desktop: `File → Add local repository` → pilih
   `D:\Hermes-Project\trading\tapcheck` → `Publish repository`. (Public lebih simpel untuk juri.)
2. Buka **Cloudflare Dashboard → Workers & Pages → `tapcheck-api`** (project LAMA, jangan bikin baru,
   supaya secret `COINGECKO_API_KEY` tetap kepakai).
3. Tab **Settings → Build** → **Connect to Git** → pilih repo + branch `main`, lalu:
   - **Root directory**: `backend`
   - **Build command**: (kosongkan)
   - **Build output directory**: `public`
4. **Save and Deploy**. Cloudflare akan build + deploy tiap kali kamu push.
5. Cek: buka https://tapcheck-api.pages.dev/health → harus `{"ok":true,...,"coingeckoConfigured":true}`.

## Cara B — wrangler (kalau ada terminal di mesin lain)

```bash
cd backend
npx wrangler pages deploy public --project-name tapcheck-api
```

## Opsional — aktifkan rate limit lintas-isolate (KV)

Binding `RATE_LIMITER` (rate limiting native) **hanya ada di Workers, bukan Pages**, jadi di Pages
yang dipakai adalah tier KV:

1. Dashboard → **Storage & Databases → KV → Create instance**, nama `tapcheck-rate-limit`.
2. Balik ke project `tapcheck-api` → **Settings → Bindings** (atau *Functions → KV namespace bindings*)
   → **Add → KV namespace**: Variable name **`RATE_LIMIT_KV`**, pilih instance di atas → Save.
3. **Redeploy** (Retry deployment / push commit kosong).

Tanpa KV pun API tetap jalan: limiter turun ke in-memory per-isolate (proteksi lemah tapi tidak error).

## Setelah deploy — yang perlu dicek

- `GET /health` → `ok:true`
- `GET /api/discover` → ada data, bukan 500
- 70 request cepat ke `/api/inspect?...` → harus muncul 429 setelah ~60
- App: input ticker di tab Check → hasil muncul (app pakai `EXPO_PUBLIC_API_URL=https://tapcheck-api.pages.dev`)
