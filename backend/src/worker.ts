import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { analyzeMemecoinIntel } from './bundleAnalyzer.js';
import { CoinGeckoClient } from './coingecko.js';
import { BASE58_REGEX, parseSolanaInput } from './parser.js';
import { classifyHolding, NATIVE_SOL_ADDRESS, WRAPPED_SOL_MINT } from './holdings.js';
import { probeAmountRaw, probeSellRoute } from './jupiter.js';
import { isEmptyMarket, parseMarketSnapshot } from './marketData.js';
import { parseOhlcvRows, tailHours } from './chart.js';
import { evaluateRadarRule, type RadarRuleLike } from './alertRules.js';
import {
  deleteRegistration,
  isValidExpoToken,
  listRegistrations,
  PUSH_COOLDOWN_SECONDS,
  pushCooldownKey,
  sanitiseRules,
  saveRegistration,
  type KvStore,
} from './watchStore.js';
import { buildPushMessages, sendExpoPushTickets, type FiredAlert } from './push.js';
import { buildTelemetryRecord, type TelemetryInput } from './telemetryRecord.js';
import { chooseIndexedMint, rankPools } from './search.js';
import { KNOWN_ISSUER_MANAGED_MINTS, assessToken, computeSpread } from './riskEngine.js';
import { canMatchRwaBySymbol, findRwaMarket, rwaReferencePrice } from './rwaMatch.js';
import {
  SKR_TOKEN_MINT,
  checkSeekerGenesisToken,
  getMintRiskFlags,
  getPrimarySkrDomain,
  getSkrTokenBalance,
  isWalletAccount,
  resolveSkrDomain,
} from './solana.js';
import type {
  ChartPoint,
  EndpointStatus,
  FeaturedCategories,
  FeaturedDiscoveryItem,
  InspectResponse,
  MemecoinIntel,
  RadarCheckResult,
  RadarRule,
  RwaSpreadMetrics,
  TokenSecurityMetrics,
  WalletHolding,
  WalletInsightItem,
  WalletResponse,
} from './types.js';

export interface WorkerEnv {
  COINGECKO_API_KEY?: string;
  COINGECKO_API_TIER?: string;
  SOLANA_MAINNET_RPC?: string;
  ALLOWED_ORIGINS?: string;
  /** Native Cloudflare Rate Limiting binding (wrangler.toml → unsafe.bindings). */
  RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /**
   * Durable Object namespace from the `tapcheck-rate-limiter` Worker
   * (rate-limiter/worker.mjs): one object per client IP, counted globally.
   */
  RATE_LIMIT_DO?: RateLimitNamespace;
  /** Optional KV namespace used as a shared rate-limit counter fallback. */
  RATE_LIMIT_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  };
  /** KV namespace holding push registrations + their radar rules. */
  WATCH_KV?: KvStore;
  /** Shared secret required by /api/watch/scan (scheduler caller). */
  CRON_SECRET?: string;
  /** Required only if enhanced push security is enabled in Expo. */
  EXPO_ACCESS_TOKEN?: string;
}

const COINGECKO_ATTRIBUTION = 'Data powered by CoinGecko API (https://www.coingecko.com)';
const DEFAULT_MAINNET_RPC = 'https://solana-rpc.publicnode.com';
/**
 * `api.mainnet-beta.solana.com` answers Cloudflare Worker egress with HTTP 403,
 * so a configured-but-blocked endpoint is replaced with the reachable default.
 */
function resolveRpcUrl(env: { SOLANA_MAINNET_RPC?: string }): string {
  const configured = env.SOLANA_MAINNET_RPC?.trim();
  if (!configured) return DEFAULT_MAINNET_RPC;
  if (/api\.mainnet-beta\.solana\.com/.test(configured)) return DEFAULT_MAINNET_RPC;
  return configured;
}

// Reuse CoinGeckoClient + TtlCache across warm isolate requests
let cachedClientKey = '';
let cachedClient: CoinGeckoClient | null = null;

function getCoinGeckoClient(env: WorkerEnv): CoinGeckoClient {
  const apiKey = (env.COINGECKO_API_KEY ?? '').trim();
  const tier = env.COINGECKO_API_TIER === 'demo' ? 'demo' : 'pro';
  const fingerprint = `${tier}:${apiKey.length}:${apiKey.slice(0, 6)}:${apiKey.slice(-4)}`;
  if (!cachedClient || cachedClientKey !== fingerprint) {
    cachedClient = new CoinGeckoClient({ apiKey, tier });
    cachedClientKey = fingerprint;
  }
  return cachedClient;
}

const app = new Hono<{ Bindings: WorkerEnv }>();

app.use('*', secureHeaders());
app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS ?? '*').trim();
  const originOption =
    allowed === '*' ? '*' : allowed.split(',').map((s) => s.trim());
  const corsMiddleware = cors({ origin: originOption });
  return corsMiddleware(c, next);
});

// ── Rate limiting ────────────────────────────────────────────────────────────
// Per client IP, first available tier wins:
// 1. RATE_LIMITER  — native Cloudflare Rate Limiting binding (Workers only).
// 2. RATE_LIMIT_DO — Durable Object in the tapcheck-rate-limiter Worker. Global
//    and exact, no KV writes; this is the production tier for the Pages project.
// 3. RATE_LIMIT_KV — KV counter (eventually consistent, spends KV write quota).
// 4. per-isolate memory — local dev, and the fallback if a tier above errors.
const RATE_WINDOW_MS = 60_000;
/**
 * Generous on purpose: Indonesian carriers put many phones behind one CGNAT
 * address, and a global counter (unlike the old per-isolate one) really counts
 * all of them together.
 */
export const RATE_MAX_REQUESTS = 120;
/** A slow limiter must not slow the API: past this, fall back to memory. */
const RATE_LIMIT_DO_TIMEOUT_MS = 1_500;

interface RateLimitHit {
  allowed: boolean;
  retryAfterMs: number;
}

export interface RateLimitNamespace {
  idFromName(name: string): unknown;
  get(id: never): { hit(limit: number, windowMs: number): Promise<RateLimitHit> };
}

interface RateLimitVerdict {
  limited: boolean;
  retryAfterSec: number;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('rate limiter timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function checkRateLimit(env: WorkerEnv, ip: string): Promise<RateLimitVerdict> {
  const windowSec = Math.ceil(RATE_WINDOW_MS / 1000);
  const native = env.RATE_LIMITER;
  if (native && typeof native.limit === 'function') {
    const res = await native.limit({ key: ip });
    return { limited: !res.success, retryAfterSec: windowSec };
  }

  const durable = env.RATE_LIMIT_DO;
  if (durable) {
    try {
      const stub = durable.get(durable.idFromName(ip) as never);
      const res = await withTimeout(stub.hit(RATE_MAX_REQUESTS, RATE_WINDOW_MS), RATE_LIMIT_DO_TIMEOUT_MS);
      return { limited: !res.allowed, retryAfterSec: Math.max(1, Math.ceil(res.retryAfterMs / 1000)) };
    } catch {
      // Limiter unavailable: fall through to the per-isolate guard rather than
      // failing every request.
    }
  } else {
    const kv = env.RATE_LIMIT_KV;
    if (kv) {
      const windowKey = Math.floor(Date.now() / RATE_WINDOW_MS).toString();
      const key = `rl:${windowKey}:${ip}`;
      try {
        const current = Number((await kv.get(key)) ?? '0');
        if (current >= RATE_MAX_REQUESTS) return { limited: true, retryAfterSec: windowSec };
        await kv.put(key, String(current + 1), { expirationTtl: 120 });
        return { limited: false, retryAfterSec: 0 };
      } catch {
        // KV unavailable → fall back to memory rather than locking users out.
      }
    }
  }

  const now = Date.now();
  if (rateBuckets.size > 2_000) {
    for (const [k, v] of rateBuckets) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { limited: false, retryAfterSec: 0 };
  }
  bucket.count += 1;
  return {
    limited: bucket.count > RATE_MAX_REQUESTS,
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

app.use('/api/*', async (c, next) => {
  // The scheduler is authenticated by CRON_SECRET and shares Cloudflare egress IPs.
  if (c.req.path === '/api/watch/scan') return next();
  const ip =
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'local';
  const verdict = await checkRateLimit(c.env, ip);
  if (verdict.limited) {
    // Tell clients when they may retry instead of letting them hammer the edge.
    return c.json(
      {
        error: 'RATE_LIMITED',
        message: 'Too many requests. Please wait a moment and try again.',
      },
      429,
      { 'Retry-After': String(verdict.retryAfterSec) }
    );
  }
  await next();
});

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function stripSolanaPrefix(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  const stripped = id.startsWith('solana_') ? id.slice('solana_'.length) : id;
  return BASE58_REGEX.test(stripped) ? stripped : null;
}

function selectDeepestPool(
  poolsArr: Array<Record<string, unknown>>
): Record<string, unknown> | null {
  let best: Record<string, unknown> | null = null;
  let bestReserve = -1;
  for (const p of poolsArr) {
    const rec = asRecord(p);
    if (!rec) continue;
    const attr = asRecord(rec.attributes);
    const reserve = toFiniteNumber(attr?.reserve_in_usd) ?? 0;
    if (reserve > bestReserve) {
      bestReserve = reserve;
      best = rec;
    }
  }
  return best;
}

function extractPoolPriceForToken(
  pool: Record<string, unknown> | null,
  tokenAddress: string
): number | null {
  if (!pool) return null;
  const attr = asRecord(pool.attributes);
  const direct = toFiniteNumber(attr?.token_price_usd);
  if (direct !== null) return direct;

  const rel = asRecord(pool.relationships);
  const baseId = stripSolanaPrefix(asRecord(asRecord(rel?.base_token)?.data)?.id);
  const quoteId = stripSolanaPrefix(asRecord(asRecord(rel?.quote_token)?.data)?.id);
  if (quoteId === tokenAddress) {
    return toFiniteNumber(attr?.quote_token_price_usd);
  }
  if (baseId === tokenAddress || baseId === null) {
    return toFiniteNumber(attr?.base_token_price_usd);
  }
  return null;
}

function parseAuthorityFlag(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'yes' || lower === 'true') return true;
    if (lower === 'no' || lower === 'false' || lower === 'none' || lower === '') return false;
    if (BASE58_REGEX.test(raw.trim())) return true;
  }
  return null;
}

function extractTokenInspectData(
  tokenAddress: string,
  infoRaw: Record<string, unknown> | null,
  poolsRaw: Record<string, unknown> | null,
  holdersRaw: Record<string, unknown> | null,
  tradersRaw: Record<string, unknown> | null,
  tradesRaw: Record<string, unknown> | null,
  ohlcvRaw: Record<string, unknown> | null,
  rwaMarkets: Array<Record<string, unknown>> | null
): {
  found: boolean;
  token: InspectResponse['token'];
  security: TokenSecurityMetrics;
  rwa: RwaSpreadMetrics | null;
  memecoinIntel: MemecoinIntel;
  chart24h: ChartPoint[];
  chart7d: ChartPoint[];
} {
  const infoData = asRecord(infoRaw?.data);
  const infoAttr = asRecord(infoData?.attributes);

  const poolsArr = Array.isArray(poolsRaw?.data)
    ? (poolsRaw.data as Array<Record<string, unknown>>)
    : [];
  const primaryPool = selectDeepestPool(poolsArr);
  const primaryPoolAttr = asRecord(primaryPool?.attributes);
  const primaryPoolRel = asRecord(primaryPool?.relationships);
  const dexData = asRecord(asRecord(primaryPoolRel?.dex)?.data);

  const found = infoAttr !== null || primaryPool !== null;

  const priceUsd =
    extractPoolPriceForToken(primaryPool, tokenAddress) ??
    toFiniteNumber(infoAttr?.price_usd);
  const priceChangeRec = asRecord(primaryPoolAttr?.price_change_percentage);
  const priceChange24hPct = toFiniteNumber(priceChangeRec?.h24);
  const fdvUsd =
    toFiniteNumber(infoAttr?.fdv_usd) ?? toFiniteNumber(primaryPoolAttr?.fdv_usd);

  const liquidityUsd = toFiniteNumber(primaryPoolAttr?.reserve_in_usd);
  const totalReserveUsd =
    toFiniteNumber(infoAttr?.total_reserve_in_usd) ?? liquidityUsd;
  const volumeRec = asRecord(primaryPoolAttr?.volume_usd);
  const volume24hUsd = toFiniteNumber(volumeRec?.h24);

  let poolAgeMinutes: number | null = null;
  if (typeof primaryPoolAttr?.pool_created_at === 'string') {
    const createdMs = Date.parse(primaryPoolAttr.pool_created_at);
    if (Number.isFinite(createdMs)) {
      poolAgeMinutes = Math.max(0, (Date.now() - createdMs) / 60_000);
    }
  }

  const mintAuthorityEnabled = parseAuthorityFlag(infoAttr?.mint_authority);
  const freezeAuthorityEnabled = parseAuthorityFlag(infoAttr?.freeze_authority);
  const gtScore = toFiniteNumber(infoAttr?.gt_score);
  const devHoldingPct = toFiniteNumber(infoAttr?.developer_holding_percentage);

  const dist = asRecord(infoAttr?.holders);
  const holderCount = toFiniteNumber(dist?.count);

  let top10HolderPct: number | null = null;
  const holdersData = asRecord(holdersRaw?.data);
  const holdersAttr = asRecord(holdersData?.attributes);
  const holderList = Array.isArray(holdersAttr?.holders)
    ? (holdersAttr.holders as Array<Record<string, unknown>>)
    : [];
  if (holderList.length > 0) {
    let sum = 0;
    for (const h of holderList.slice(0, 10)) {
      const pct = toFiniteNumber(h.percentage);
      if (pct !== null) sum += pct;
    }
    top10HolderPct = Math.round(sum * 100) / 100;
  } else {
    const distPct = asRecord(dist?.distribution_percentage);
    const top10Str = toFiniteNumber(distPct?.top_10);
    if (top10Str !== null) top10HolderPct = Math.round(top10Str * 100) / 100;
  }

  let topTradersSellRatio: number | null = null;
  let topTradersCount: number | null = null;
  const tradersData = asRecord(tradersRaw?.data);
  const tradersAttr = asRecord(tradersData?.attributes);
  const tradersList = Array.isArray(tradersAttr?.traders)
    ? (tradersAttr.traders as Array<Record<string, unknown>>)
    : [];
  if (tradersList.length > 0) {
    topTradersCount = tradersList.length;
    let netSellers = 0;
    for (const t of tradersList) {
      const sold = toFiniteNumber(t.total_sell_usd) ?? 0;
      const bought = toFiniteNumber(t.total_buy_usd) ?? 0;
      if (sold > bought) netSellers++;
    }
    topTradersSellRatio = netSellers / tradersList.length;
  }

  const ohlcvList = Array.isArray(
    asRecord(asRecord(ohlcvRaw?.data)?.attributes)?.ohlcv_list
  )
    ? (asRecord(asRecord(ohlcvRaw?.data)?.attributes)?.ohlcv_list as Array<unknown[]>)
    : [];
  const chart7d = parseOhlcvRows(ohlcvList);
  const chart24h = tailHours(chart7d, 24);

  const poolNameStr = typeof primaryPoolAttr?.name === 'string' ? primaryPoolAttr.name : '';
  const inferredSymbol = poolNameStr.includes('/')
    ? poolNameStr.split('/')[0]?.trim() ?? 'UNKNOWN'
    : 'UNKNOWN';

  const symbol = typeof infoAttr?.symbol === 'string' ? infoAttr.symbol : inferredSymbol;
  const name = typeof infoAttr?.name === 'string' ? infoAttr.name : symbol;

  // Ticker-spoofed scam tokens must not borrow a stock's reference price, so a
  // ticker match needs a verified listing or deep liquidity (see rwaMatch.ts).
  const isVerifiedListing =
    infoAttr?.gt_verified === true ||
    (typeof infoAttr?.coingecko_coin_id === 'string' && infoAttr.coingecko_coin_id.trim().length > 0);

  let rwa: RwaSpreadMetrics | null = null;
  const matched = findRwaMarket(rwaMarkets, {
    tokenAddress,
    symbol,
    coinId: typeof infoAttr?.coingecko_coin_id === 'string' ? infoAttr.coingecko_coin_id : null,
    allowSymbolMatch: canMatchRwaBySymbol({ verifiedListing: isVerifiedListing, liquidityUsd }),
  });
  if (matched) {
    const refPrice = rwaReferencePrice(matched);
    const spread = computeSpread(priceUsd, refPrice);
    rwa = {
      rwaId: typeof matched.id === 'string' ? matched.id : symbol.toLowerCase(),
      assetName: typeof matched.name === 'string' ? matched.name : name,
      issuer: typeof matched.asset_type === 'string' ? matched.asset_type : null,
      solanaPoolPriceUsd: priceUsd,
      referencePriceUsd: refPrice,
      spreadPct: spread.spreadPct,
      status: spread.status,
    };
  }

  const tradesList = Array.isArray(tradesRaw?.data)
    ? (tradesRaw.data as Array<Record<string, unknown>>)
    : [];
  const devAddress =
    typeof infoAttr?.developer_address === 'string' && infoAttr.developer_address.trim()
      ? infoAttr.developer_address.trim()
      : null;

  const isEstablishedVerified =
    isVerifiedListing && (holderCount ?? 0) >= 10_000 && (poolAgeMinutes ?? 0) >= 10_080;

  const memecoinIntel = analyzeMemecoinIntel({
    holdersList: holderList,
    tradersList,
    tradesList,
    devAddress,
    devHoldingPct,
    poolAgeMinutes,
    isEstablishedVerified,
    currentPriceUsd: priceUsd,
  });

  return {
    found,
    token: {
      address: tokenAddress,
      name,
      symbol,
      imageUrl: typeof infoAttr?.image_url === 'string' ? infoAttr.image_url : null,
      priceUsd,
      priceChange24hPct,
      fdvUsd,
      primaryPoolAddress:
        typeof primaryPoolAttr?.address === 'string' ? primaryPoolAttr.address : null,
      primaryDex: typeof dexData?.id === 'string' ? dexData.id : null,
    },
    security: {
      mintAuthorityEnabled,
      freezeAuthorityEnabled,
      gtScore,
      poolAgeMinutes,
      liquidityUsd,
      totalReserveUsd,
      volume24hUsd,
      holderCount,
      top10HolderPct,
      devHoldingPct,
      topTradersSellRatio,
      topTradersCount,
    },
    rwa,
    memecoinIntel,
    chart24h,
    chart7d,
  };
}

app.get('/', (c) => {
  return c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TapCheck — Solana Seeker API Proxy</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0B0E14; color: #E6EDF3; max-width: 680px; margin: 48px auto; padding: 0 20px; line-height: 1.6; }
    h1 { color: #14F195; margin-bottom: 4px; }
    a { color: #14F195; }
    code { background: #131823; padding: 2px 6px; border-radius: 6px; border: 1px solid #253047; }
    .card { background: #131823; border: 1px solid #253047; border-radius: 12px; padding: 16px; margin-top: 20px; }
  </style>
</head>
<body>
  <h1>TapCheck API</h1>
  <p>Solana Seeker pre-trade safety, RWA fair-price spread, and wallet PnL proxy.</p>
  <div class="card">
    <p><strong>Endpoints:</strong></p>
    <ul>
      <li><a href="/health">/health</a></li>
      <li><a href="/api/inspect?q=NVDAx">GET /api/inspect?q=NVDAx</a></li>
      <li><code>GET /api/wallet/:addressOrSkr</code></li>
      <li><a href="/api/rwa/featured">GET /api/rwa/featured</a></li>
      <li><code>POST /api/radar/check</code></li>
    </ul>
    <p><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a></p>
  </div>
  <p style="color:#8B949E;font-size:13px;margin-top:24px;">Data powered by <a href="https://www.coingecko.com">CoinGecko API</a>.</p>
</body>
</html>`);
});

/**
 * Client-side error reports.
 *
 * Workers Logs captures console output, so a one-line JSON record per failure is
 * enough to see which screens break in the field without shipping an SDK.
 * Payloads are truncated and never echo wallet keys.
 */
app.post('/api/telemetry', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'BAD_JSON' }, 400);
  }
  const record = buildTelemetryRecord((body ?? {}) as TelemetryInput, {
    country: c.req.raw.headers.get('cf-ipcountry'),
  });
  console.log(JSON.stringify(record));
  return c.body(null, 204);
});

app.get('/health', (c) => {
  const cg = getCoinGeckoClient(c.env);
  return c.json({
    ok: true,
    service: 'tapcheck-backend',
    runtime: 'cloudflare-workers',
    coingeckoConfigured: cg.isConfigured(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/inspect', async (c) => {
  const rawQuery = c.req.query('q') ?? '';
  const parsed = parseSolanaInput(rawQuery);

  if (parsed.kind === 'UNKNOWN') {
    return c.json(
      {
        error: 'INVALID_INPUT',
        message:
          'Provide a Solana token/pool address, ticker symbol (e.g. NVDAx, BONK), DexScreener/Pump.fun URL, or .skr domain.',
      },
      400
    );
  }

  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json(
      {
        error: 'COINGECKO_API_KEY_NOT_CONFIGURED',
        message: 'Backend proxy is missing COINGECKO_API_KEY secret.',
      },
      503
    );
  }

  const endpointsUsed: EndpointStatus[] = [];
  // Wallet payloads list native SOL under the System Program id, which is not a
  // token: inspect it as wrapped SOL, the mint DEX pools and CoinGecko use.
  let resolvedAddress = parsed.value === NATIVE_SOL_ADDRESS ? WRAPPED_SOL_MINT : parsed.value;
  const skrDomain: string | null = null;

  if (parsed.kind === 'SKR_DOMAIN') {
    // A .skr name is a person, not a token: point the app at the Wallet tab.
    const owner = await resolveSkrDomain(parsed.value);
    if (!owner) {
      return c.json(
        {
          error: 'SKR_DOMAIN_NOT_FOUND',
          message: `Could not resolve ${parsed.value} on Solana.`,
        },
        404
      );
    }
    return c.json(
      {
        error: 'IS_WALLET',
        message: `${parsed.value} is a wallet. Open it in the Wallet tab.`,
        walletAddress: owner,
        skrDomain: parsed.value,
      },
      422
    );
  } else if (parsed.kind === 'SEARCH_QUERY') {
    const searchRes = await cg.searchSolanaPools(parsed.value);
    endpointsUsed.push(searchRes.status);
    const searchPools = Array.isArray(searchRes.data?.data)
      ? (searchRes.data.data as Array<Record<string, unknown>>)
      : [];
    // Tickers are squatted (vanity mints, fake deep pools), so candidate mints
    // are checked against CoinGecko's index in one batched call and the indexed
    // token with the largest market cap wins.
    const ranked = rankPools(searchPools.slice(0, 20), parsed.value);
    const candidateMints = ranked
      .map((p) => {
        const id = asRecord(asRecord(asRecord(p.relationships)?.base_token)?.data)?.id;
        return typeof id === 'string' ? id.replace(/^solana_/, '') : '';
      })
      .filter(Boolean)
      .slice(0, 8);
    const metaByMint = new Map<string, { symbol: string | null; coinId: string | null; fdvUsd: number | null }>();
    if (candidateMints.length > 0) {
      const multiRes = await cg.getMultiTokens([...new Set(candidateMints)]);
      endpointsUsed.push(multiRes.status);
      const list = Array.isArray(multiRes.data?.data)
        ? (multiRes.data.data as Array<Record<string, unknown>>)
        : [];
      for (const item of list) {
        const attr = asRecord(item.attributes);
        const addr = typeof attr?.address === 'string' ? attr.address : '';
        if (!addr) continue;
        metaByMint.set(addr, {
          symbol: typeof attr?.symbol === 'string' ? attr.symbol : null,
          coinId: typeof attr?.coingecko_coin_id === 'string' ? attr.coingecko_coin_id : null,
          fdvUsd: toFiniteNumber(attr?.fdv_usd),
        });
      }
    }

    const baseMint =
      chooseIndexedMint(ranked, metaByMint, parsed.value) ??
      stripSolanaPrefix(
        asRecord(asRecord(asRecord(ranked[0]?.relationships)?.base_token)?.data)?.id
      );
    if (!baseMint) {
      return c.json(
        {
          error: 'TOKEN_NOT_FOUND',
          message: `No active Solana DEX pool found matching "${parsed.value}".`,
        },
        404
      );
    }
    resolvedAddress = baseMint;
  }

  let [infoRes, poolsRes] = await Promise.all([
    cg.getTokenInfo(resolvedAddress),
    cg.getTokenPools(resolvedAddress),
  ]);

  const initialPools = Array.isArray(poolsRes.data?.data) ? poolsRes.data.data : [];
  if (!infoRes.status.ok && initialPools.length === 0) {
    const poolLookup = await cg.getPoolByAddress(resolvedAddress);
    endpointsUsed.push(poolLookup.status);
    const poolData = asRecord(poolLookup.data?.data);
    const baseMintFromPool = stripSolanaPrefix(
      asRecord(asRecord(asRecord(poolData?.relationships)?.base_token)?.data)?.id
    );
    if (baseMintFromPool) {
      resolvedAddress = baseMintFromPool;
      [infoRes, poolsRes] = await Promise.all([
        cg.getTokenInfo(resolvedAddress),
        cg.getTokenPools(resolvedAddress),
      ]);
    }
  }

  const tokenCoinId =
    typeof asRecord(infoRes.data?.data)?.attributes === 'object'
      ? ((): string | null => {
          const attr = asRecord(asRecord(asRecord(infoRes.data?.data)?.attributes));
          const id = attr?.coingecko_coin_id;
          return typeof id === 'string' && id.length > 0 ? id : null;
        })()
      : null;

  const rpcUrl = resolveRpcUrl(c.env);
  const [holdersRes, tradersRes, tradesRes, ohlcvRes, rwaRes, authorityRes, categoriesRes] =
    await Promise.all([
      cg.getTokenTopHolders(resolvedAddress),
      cg.getTokenTopTraders(resolvedAddress),
      cg.getTokenTrades(resolvedAddress),
      cg.getTokenOhlcvHour(resolvedAddress),
      cg.getRwaMarkets(),
      // Chain is authoritative for mint/freeze authority and Token-2022
      // extensions; CoinGecko omits both for many mints.
      getMintRiskFlags(rpcUrl, resolvedAddress),
      // Categories decide whether the memecoin model even applies (stablecoins
      // and LSTs are issuer-managed, not long-tail).
      tokenCoinId ? cg.getCoinCategories(tokenCoinId) : Promise.resolve({ data: null, status: null }),
    ]);

  endpointsUsed.push(
    infoRes.status,
    poolsRes.status,
    holdersRes.status,
    tradersRes.status,
    tradesRes.status,
    ohlcvRes.status,
    rwaRes.status
  );

  const extracted = extractTokenInspectData(
    resolvedAddress,
    infoRes.data,
    poolsRes.data,
    holdersRes.data,
    tradersRes.data,
    tradesRes.data,
    ohlcvRes.data,
    rwaRes.data
  );

  if (!extracted.found) {
    if (parsed.kind === 'SOLANA_ADDRESS' && (await isWalletAccount(resolveRpcUrl(c.env), resolvedAddress))) {
      return c.json(
        {
          error: 'IS_WALLET',
          message: 'This is a wallet address. Open it in the Wallet tab.',
          walletAddress: resolvedAddress,
          skrDomain: null,
        },
        422
      );
    }
    return c.json(
      {
        error: 'TOKEN_NOT_FOUND',
        message:
          'Address is not a recognized Solana token or active DEX pool (if this is a wallet address, open the Wallet tab).',
      },
      404
    );
  }

  // Chain read wins when available; keep the CoinGecko value only if RPC failed.
  if (authorityRes.mintAuthorityEnabled !== null) {
    extracted.security.mintAuthorityEnabled = authorityRes.mintAuthorityEnabled;
  }
  if (authorityRes.freezeAuthorityEnabled !== null) {
    extracted.security.freezeAuthorityEnabled = authorityRes.freezeAuthorityEnabled;
  }
  extracted.security.tokenProgram = authorityRes.tokenProgram;
  extracted.security.transferFeeBps = authorityRes.transferFeeBps;
  extracted.security.permanentDelegate = authorityRes.permanentDelegate;
  extracted.security.transferHook = authorityRes.transferHook;
  extracted.security.defaultFrozen = authorityRes.defaultFrozen;
  extracted.security.nonTransferable = authorityRes.nonTransferable;
  extracted.security.closeMintAuthority = authorityRes.closeMintAuthority;

  // Sell probe (a token you cannot swap back to SOL is the classic honeypot) and
  // the coin-indexed market block are independent, so they run together.
  // Wrapped SOL is SOL: it always unwraps 1:1, and its on-chain supply is 0, so
  // a Jupiter probe would have no amount to quote and report "unknown".
  const isSol = resolvedAddress === NATIVE_SOL_ADDRESS || resolvedAddress === WRAPPED_SOL_MINT;
  const [probe, marketRes] = await Promise.all([
    isSol
      ? Promise.resolve({ sellable: true, priceImpactPct: 0 })
      : probeSellRoute(
          resolvedAddress,
          probeAmountRaw(extracted.token.priceUsd, authorityRes.decimals, authorityRes.supplyRaw)
        ),
    tokenCoinId ? cg.getCoinMarketData(tokenCoinId) : Promise.resolve(null),
  ]);
  if (probe) {
    extracted.security.sellable = probe.sellable;
    extracted.security.sellPriceImpactPct = probe.priceImpactPct;
  }

  const tokenCategories = Array.isArray(categoriesRes.data?.categories)
    ? (categoriesRes.data?.categories as string[])
    : null;

  // Market cap, 1h move and the ATH drawdown that the card shows next to price.
  // Omitted entirely for unindexed tokens.
  let marketBlock: ReturnType<typeof parseMarketSnapshot> | undefined;
  if (marketRes) {
    const snapshot = parseMarketSnapshot(marketRes.data);
    if (!isEmptyMarket(snapshot)) marketBlock = snapshot;
    if (marketRes.status) endpointsUsed.push(marketRes.status);
  }

  const assessment = assessToken({
    tokenAddress: resolvedAddress,
    security: extracted.security,
    rwa: extracted.rwa,
    bundle: extracted.memecoinIntel.bundle,
    categories: tokenCategories,
    tokenSymbol: extracted.token.symbol,
    tokenName: extracted.token.name,
    priceUsd: extracted.token.priceUsd,
  });

  const payload: InspectResponse = {
    query: parsed,
    resolvedAddress,
    skrDomain,
    token: extracted.token,
    security: extracted.security,
    market: marketBlock,
    rwa: extracted.rwa,
    memecoinIntel: extracted.memecoinIntel,
    assessment,
    chart24h: extracted.chart24h,
    chart7d: extracted.chart7d,
    endpointsUsed,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
  // Upstream results are cached server-side, so a short edge cache keeps repeat
  // opens from spending CoinGecko quota (and shields the card from bursts).
  c.header('Cache-Control', 'public, max-age=15, s-maxage=30');

  return c.json(payload);
});

/**
 * SKR balance for the wallet card. The chain read wins; when the RPC could not
 * answer (keyless endpoints refuse indexed calls) the CoinGecko wallet payload
 * already lists SKR, so use that instead of reporting a false 0.
 */
export function resolveSkrBalance(
  rpcBalance: number | null,
  rawHoldings: Array<Record<string, unknown>>
): number {
  if (rpcBalance !== null) return rpcBalance;
  const row = rawHoldings.find(
    (h) => h.address === SKR_TOKEN_MINT || h.token_address === SKR_TOKEN_MINT
  );
  if (!row) return 0;
  return toFiniteNumber(row.balance) ?? toFiniteNumber(row.amount) ?? 0;
}

app.get('/api/wallet/:addressOrSkr', async (c) => {
  const param = c.req.param('addressOrSkr') ?? '';
  const parsed = parseSolanaInput(param);

  if (parsed.kind !== 'SOLANA_ADDRESS' && parsed.kind !== 'SKR_DOMAIN') {
    return c.json(
      {
        error: 'INVALID_WALLET',
        message: 'Provide a valid Solana wallet address or .skr domain.',
      },
      400
    );
  }

  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json(
      {
        error: 'COINGECKO_API_KEY_NOT_CONFIGURED',
        message: 'Backend proxy is missing COINGECKO_API_KEY secret.',
      },
      503
    );
  }

  const rpcUrl = resolveRpcUrl(c.env);
  let walletAddress = parsed.value;
  let skrDomain: string | null = null;
  if (parsed.kind === 'SKR_DOMAIN') {
    skrDomain = parsed.value;
    const owner = await resolveSkrDomain(parsed.value);
    if (!owner) {
      return c.json(
        {
          error: 'SKR_DOMAIN_NOT_FOUND',
          message: `Could not resolve ${parsed.value}.`,
        },
        404
      );
    }
    walletAddress = owner;
  }

  const [balancesRes, pnlRes, insightsRes, skrBalance, sgtInfo, primarySkr] =
    await Promise.all([
      cg.getWalletBalances(walletAddress),
      cg.getWalletPnl(walletAddress),
      cg.getInsights(),
      getSkrTokenBalance(rpcUrl, walletAddress),
      checkSeekerGenesisToken(rpcUrl, walletAddress),
      skrDomain ? Promise.resolve(skrDomain) : getPrimarySkrDomain(walletAddress),
    ]);

  const endpointsUsed: EndpointStatus[] = [
    balancesRes.status,
    pnlRes.status,
    insightsRes.status,
  ];

  const balAttrs = asRecord(asRecord(balancesRes.data?.data)?.attributes);
  const rawHoldings = Array.isArray(balAttrs?.balances)
    ? (balAttrs.balances as Array<Record<string, unknown>>)
    : [];

  const pnlAttrs = asRecord(asRecord(pnlRes.data?.data)?.attributes);
  const pnlMap = new Map<string, { realised: number | null; unrealised: number | null }>();
  const pnlTokens = Array.isArray(pnlAttrs?.token_stats)
    ? (pnlAttrs.token_stats as Array<Record<string, unknown>>)
    : [];
  for (const t of pnlTokens) {
    const addr = typeof t.address === 'string' ? t.address : '';
    if (addr) {
      pnlMap.set(addr, {
        realised: toFiniteNumber(t.realized_pnl_usd) ?? toFiniteNumber(t.realised_pnl_usd),
        unrealised: toFiniteNumber(t.unrealized_pnl_usd) ?? toFiniteNumber(t.unrealised_pnl_usd),
      });
    }
  }

  let computedTotalUsd = 0;
  const heldCoinIds = new Set<string>();
  /** mint address -> CoinGecko coin id (from the wallet payload or a lookup). */
  const coinIdByAddress = new Map<string, string>();
  const holdings: WalletHolding[] = [];
  // Keep the 40 most valuable holdings, not the first 40 the API happened to list.
  const rankedHoldings = [...rawHoldings].sort(
    (a, b) => (toFiniteNumber(b.value_usd) ?? 0) - (toFiniteNumber(a.value_usd) ?? 0)
  );
  for (const attr of rankedHoldings.slice(0, 40)) {
    const address =
      typeof attr.address === 'string'
        ? attr.address
        : typeof attr.token_address === 'string'
          ? attr.token_address
          : '';
    const symbol = typeof attr.symbol === 'string' ? attr.symbol : 'TOKEN';
    const name = typeof attr.name === 'string' ? attr.name : symbol;
    const coinId = typeof attr.coingecko_coin_id === 'string' ? attr.coingecko_coin_id : null;
    if (coinId) heldCoinIds.add(coinId);
    const balance = toFiniteNumber(attr.balance) ?? toFiniteNumber(attr.amount) ?? 0;
    const valueUsd = toFiniteNumber(attr.value_usd) ?? 0;
    const priceUsd = toFiniteNumber(attr.price_usd);
    const priceChange24hPct =
      toFiniteNumber(attr.h24_price_change_percentage) ??
      toFiniteNumber(attr.price_change_24h_percentage);
    const pnl = pnlMap.get(address);

    if (coinId) coinIdByAddress.set(address, coinId);
    // Tag is finalised after the multi-token + category lookups below.
    const riskTag: WalletHolding['riskTag'] = 'WATCH';

    computedTotalUsd += valueUsd;
    holdings.push({
      address,
      symbol,
      name,
      imageUrl: typeof attr.image_url === 'string' ? attr.image_url : null,
      balance,
      valueUsd,
      priceUsd,
      priceChange24hPct,
      realisedPnlUsd: pnl?.realised ?? null,
      unrealisedPnlUsd: pnl?.unrealised ?? null,
      riskTag,
    });
  }

  // ── Fill in coin ids the wallet payload omitted, then tag every holding ──
  const missingCoinId = holdings
    .map((h) => h.address)
    .filter((addr) => addr.length >= 32 && addr !== NATIVE_SOL_ADDRESS && !coinIdByAddress.has(addr));

  for (let i = 0; i < missingCoinId.length; i += 25) {
    const chunk = missingCoinId.slice(i, i + 25);
    const multiRes = await cg.getMultiTokens(chunk);
    endpointsUsed.push(multiRes.status);
    const list = Array.isArray(multiRes.data?.data)
      ? (multiRes.data.data as Array<Record<string, unknown>>)
      : [];
    for (const item of list) {
      const attr = asRecord(item.attributes);
      const addr = typeof attr?.address === 'string' ? attr.address : '';
      const id = typeof attr?.coingecko_coin_id === 'string' ? attr.coingecko_coin_id : '';
      if (addr && id) {
        coinIdByAddress.set(addr, id);
        heldCoinIds.add(id);
      }
    }
  }

  // Meme vs other indexed tokens comes from CoinGecko categories (cached 24 h).
  // Capped at 15 lookups per request and run 5 at a time so a 40-holding wallet
  // cannot trip the upstream rate limit; the rest fall back to symbol/price
  // heuristics instead of being guessed.
  const uniqueCoinIds = [...new Set(holdings.map((h) => coinIdByAddress.get(h.address)).filter(Boolean))] as string[];
  const categoriesByCoinId = new Map<string, string[]>();
  const lookupOrder = uniqueCoinIds.slice(0, 15);
  for (let i = 0; i < lookupOrder.length; i += 5) {
    const chunk = lookupOrder.slice(i, i + 5);
    const fetched = await Promise.all(chunk.map((id) => cg.getCoinCategories(id)));
    fetched.forEach((res, idx) => {
      const cats = Array.isArray(res.data?.categories) ? res.data.categories : null;
      if (cats) categoriesByCoinId.set(chunk[idx], cats);
    });
  }

  for (const holding of holdings) {
    const coinId = coinIdByAddress.get(holding.address) ?? null;
    holding.riskTag = classifyHolding({
      address: holding.address,
      symbol: holding.symbol,
      name: holding.name,
      coinId,
      valueUsd: holding.valueUsd,
      priceUsd: holding.priceUsd,
      categories: coinId ? (categoriesByCoinId.get(coinId) ?? null) : null,
    });
  }

  holdings.sort((a, b) => b.valueUsd - a.valueUsd);
  const totalValueUsd = toFiniteNumber(balAttrs?.total_value_usd) ?? computedTotalUsd;

  const realisedPnlUsd =
    toFiniteNumber(pnlAttrs?.total_realized_pnl_usd) ??
    toFiniteNumber(pnlAttrs?.total_realised_pnl_usd);
  const unrealisedPnlUsd =
    toFiniteNumber(pnlAttrs?.total_unrealized_pnl_usd) ??
    toFiniteNumber(pnlAttrs?.total_unrealised_pnl_usd);
  const totalPnlPct = toFiniteNumber(pnlAttrs?.total_pnl_percentage);

  const rawInsights = Array.isArray(insightsRes.data) ? insightsRes.data : [];
  const sortedInsights = [...rawInsights].sort((a, b) => {
    const aIds = Array.isArray(a.related_coin_ids) ? (a.related_coin_ids as string[]) : [];
    const bIds = Array.isArray(b.related_coin_ids) ? (b.related_coin_ids as string[]) : [];
    const aMatch = aIds.some((id) => heldCoinIds.has(id)) ? 1 : 0;
    const bMatch = bIds.some((id) => heldCoinIds.has(id)) ? 1 : 0;
    return bMatch - aMatch;
  });
  const insights: WalletInsightItem[] = sortedInsights.slice(0, 4).map((item, idx) => ({
    id: typeof item.id === 'string' ? item.id : `insight-${idx}`,
    title: typeof item.title === 'string' ? item.title : 'Market Insight',
    summary:
      typeof item.description === 'string'
        ? item.description
        : typeof item.summary === 'string'
          ? item.summary
          : '',
    coinId:
      Array.isArray(item.related_coin_ids) && typeof item.related_coin_ids[0] === 'string'
        ? item.related_coin_ids[0]
        : null,
    publishedAt:
      typeof item.posted_at === 'string'
        ? item.posted_at
        : typeof item.published_at === 'string'
          ? item.published_at
          : null,
  }));

  const response: WalletResponse = {
    address: walletAddress,
    skrDomain: primarySkr,
    seeker: {
      hasGenesisToken: sgtInfo.hasGenesisToken,
      sgtStatus: sgtInfo.status,
      sgtMintAddress: sgtInfo.sgtMintAddress,
      skrBalance: resolveSkrBalance(skrBalance, rawHoldings),
      skrMint: SKR_TOKEN_MINT,
    },
    portfolio: {
      totalValueUsd: Math.round(totalValueUsd * 100) / 100,
      realisedPnlUsd,
      unrealisedPnlUsd,
      totalPnlPct,
    },
    holdings,
    insights,
    endpointsUsed,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };

  return c.json(response);
});

const VERIFIED_SOLANA_RWAS: Array<{ symbol: string; name: string; mint: string }> = [
  { symbol: 'NVDAx', name: 'Nvidia xStock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
  { symbol: 'TSLAx', name: 'Tesla xStock', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB' },
  { symbol: 'SPYx', name: 'S&P 500 ETF xStock', mint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W' },
  { symbol: 'QQQx', name: 'Nasdaq-100 ETF xStock', mint: 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ' },
  { symbol: 'CRCLx', name: 'Circle xStock', mint: 'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1' },
  { symbol: 'GOOGLx', name: 'Alphabet xStock', mint: 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN' },
  { symbol: 'HOODx', name: 'Robinhood xStock', mint: 'XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg' },
  { symbol: 'METAx', name: 'Meta Platforms xStock', mint: 'Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu' },
  { symbol: 'MSTRx', name: 'MicroStrategy xStock', mint: 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ' },
  { symbol: 'GLDx', name: 'Gold ETF xStock', mint: 'Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re' },
  { symbol: 'AMZNx', name: 'Amazon xStock', mint: 'Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg' },
  { symbol: 'MSFTx', name: 'Microsoft xStock', mint: 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX' },
  { symbol: 'AAPLx', name: 'Apple xStock', mint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp' },
  { symbol: 'COINx', name: 'Coinbase xStock', mint: 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu' },
  { symbol: 'PAXG', name: 'PAX Gold (Solana)', mint: '8C9eVFUMvLQNFx3m9S9Fn5fHSMFjsyX17mawN7AWXegs' },
];

const RWA_MINT_SET = new Set(VERIFIED_SOLANA_RWAS.map((r) => r.mint));
const PAGE_SIZE = 10;

function extractMemesFromPools(
  rawTrending: Array<Record<string, unknown>>,
  limit: number
): FeaturedDiscoveryItem[] {
  const out: FeaturedDiscoveryItem[] = [];
  const seen = new Set<string>();
  for (const p of rawTrending) {
    const attr = asRecord(p.attributes);
    const rel = asRecord(p.relationships);
    const baseMint = stripSolanaPrefix(asRecord(asRecord(rel?.base_token)?.data)?.id);
    const poolName = typeof attr?.name === 'string' ? attr.name : 'Pool';
    const baseSym = poolName.split('/')[0]?.trim() ?? 'MEME';
    if (
      !baseMint ||
      seen.has(baseMint) ||
      RWA_MINT_SET.has(baseMint) ||
      KNOWN_ISSUER_MANAGED_MINTS.has(baseMint) ||
      baseSym === 'SOL' ||
      baseSym === 'USDC' ||
      baseSym === 'USDT'
    ) {
      continue;
    }
    seen.add(baseMint);
    out.push({
      kind: 'TRENDING_MEME',
      symbol: baseSym,
      name: poolName,
      query: baseMint,
      priceUsd: toFiniteNumber(attr?.base_token_price_usd),
      change24hPct: toFiniteNumber(asRecord(attr?.price_change_percentage)?.h24),
      liquidityOrVolumeUsd: toFiniteNumber(attr?.reserve_in_usd),
      imageUrl: null,
    });
    if (out.length >= limit) break;
  }
  return out;
}

function extractVettedFromPools(
  rawPools: Array<Record<string, unknown>>,
  limit: number
): FeaturedDiscoveryItem[] {
  const out: FeaturedDiscoveryItem[] = [];
  const seen = new Set<string>();
  for (const p of rawPools) {
    const attr = asRecord(p.attributes);
    const rel = asRecord(p.relationships);
    const baseMint = stripSolanaPrefix(asRecord(asRecord(rel?.base_token)?.data)?.id);
    if (!baseMint || seen.has(baseMint) || RWA_MINT_SET.has(baseMint)) continue;
    seen.add(baseMint);
    const poolName = typeof attr?.name === 'string' ? attr.name : 'Pool';
    const baseSym = poolName.split('/')[0]?.trim() ?? 'TOKEN';
    out.push({
      kind: 'VETTED_POOL',
      symbol: baseSym,
      name: poolName,
      query: baseMint,
      priceUsd: toFiniteNumber(attr?.base_token_price_usd),
      change24hPct: toFiniteNumber(asRecord(attr?.price_change_percentage)?.h24),
      liquidityOrVolumeUsd: toFiniteNumber(attr?.reserve_in_usd),
      imageUrl: null,
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchRwaPage(
  cg: CoinGeckoClient,
  page: number
): Promise<{
  items: FeaturedDiscoveryItem[];
  hasMore: boolean;
  statuses: EndpointStatus[];
}> {
  const start = (page - 1) * PAGE_SIZE;
  const slice = VERIFIED_SOLANA_RWAS.slice(start, start + PAGE_SIZE);
  if (slice.length === 0) {
    return { items: [], hasMore: false, statuses: [] };
  }
  const [rwaTokensRes, rwaMarketsRes] = await Promise.all([
    cg.getMultiTokens(slice.map((r) => r.mint)),
    cg.getRwaMarkets(),
  ]);
  const rawRwaTokens = Array.isArray(rwaTokensRes.data?.data)
    ? (rwaTokensRes.data.data as Array<Record<string, unknown>>)
    : [];
  const rwaByMint = new Map<string, Record<string, unknown>>();
  for (const t of rawRwaTokens) {
    const attr = asRecord(t.attributes);
    const addr = typeof attr?.address === 'string' ? attr.address : '';
    if (addr && attr) rwaByMint.set(addr, attr);
  }
  const rwaRefChangeBySym = new Map<string, number>();
  for (const r of rwaMarketsRes.data ?? []) {
    const s = typeof r.symbol === 'string' ? r.symbol.toLowerCase() : '';
    const chg = toFiniteNumber(asRecord(r.tokenized_market_data)?.price_change_percentage_24h);
    if (s && chg !== null) rwaRefChangeBySym.set(s, chg);
  }
  const items: FeaturedDiscoveryItem[] = slice.map((meta) => {
    const attr = rwaByMint.get(meta.mint);
    const strippedSym = meta.symbol.toLowerCase().replace(/x$/, '');
    const change24hPct =
      toFiniteNumber(asRecord(attr?.price_change_percentage)?.h24) ??
      rwaRefChangeBySym.get(strippedSym) ??
      null;
    return {
      kind: 'RWA',
      symbol: meta.symbol,
      name: meta.name,
      query: meta.mint,
      priceUsd: toFiniteNumber(attr?.price_usd),
      change24hPct,
      liquidityOrVolumeUsd: toFiniteNumber(attr?.total_reserve_in_usd),
      imageUrl: typeof attr?.image_url === 'string' ? attr.image_url : null,
    };
  });
  return {
    items,
    hasMore: start + PAGE_SIZE < VERIFIED_SOLANA_RWAS.length,
    statuses: [rwaTokensRes.status, rwaMarketsRes.status],
  };
}

app.get('/api/discover', async (c) => {
  const category = (c.req.query('category') ?? 'memes').toLowerCase();
  const pageRaw = Number(c.req.query('page') ?? 1);
  const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(10, Math.floor(pageRaw))) : 1;

  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json(
      {
        error: 'COINGECKO_API_KEY_NOT_CONFIGURED',
        message: 'Backend proxy is missing COINGECKO_API_KEY secret.',
      },
      503
    );
  }

  if (category === 'rwa') {
    const res = await fetchRwaPage(cg, page);
    return c.json({
      category: 'rwa',
      page,
      items: res.items,
      hasMore: res.hasMore,
      endpointsUsed: res.statuses,
      attribution: COINGECKO_ATTRIBUTION,
      fetchedAt: new Date().toISOString(),
    });
  }

  if (category === 'vetted') {
    const poolsRes = await cg.getVettedSolanaPools(page);
    const raw = Array.isArray(poolsRes.data?.data)
      ? (poolsRes.data.data as Array<Record<string, unknown>>)
      : [];
    const items = extractVettedFromPools(raw, PAGE_SIZE);
    return c.json({
      category: 'vetted',
      page,
      items,
      hasMore: raw.length >= PAGE_SIZE && page < 5,
      endpointsUsed: [poolsRes.status],
      attribution: COINGECKO_ATTRIBUTION,
      fetchedAt: new Date().toISOString(),
    });
  }

  // default: memes
  const trendingRes = await cg.getTrendingSolanaPools(page);
  const raw = Array.isArray(trendingRes.data?.data)
    ? (trendingRes.data.data as Array<Record<string, unknown>>)
    : [];
  const items = extractMemesFromPools(raw, PAGE_SIZE);
  return c.json({
    category: 'memes',
    page,
    items,
    hasMore: raw.length >= PAGE_SIZE && page < 5,
    endpointsUsed: [trendingRes.status],
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  });
});

app.get('/api/rwa/featured', async (c) => {
  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json(
      {
        error: 'COINGECKO_API_KEY_NOT_CONFIGURED',
        message: 'Backend proxy is missing COINGECKO_API_KEY secret.',
      },
      503
    );
  }

  const [rwaPage, poolsRes, trendingRes] = await Promise.all([
    fetchRwaPage(cg, 1),
    cg.getVettedSolanaPools(1),
    cg.getTrendingSolanaPools(1),
  ]);

  const rawTrending = Array.isArray(trendingRes.data?.data)
    ? (trendingRes.data.data as Array<Record<string, unknown>>)
    : [];
  const rawPools = Array.isArray(poolsRes.data?.data)
    ? (poolsRes.data.data as Array<Record<string, unknown>>)
    : [];

  const trendingMemes = extractMemesFromPools(rawTrending, PAGE_SIZE);
  const tokenizedRwas = rwaPage.items;
  const vettedPools = extractVettedFromPools(rawPools, PAGE_SIZE);

  const categories: FeaturedCategories = {
    trendingMemes,
    tokenizedRwas,
    vettedPools,
  };

  return c.json({
    categories,
    hasMore: {
      memes: rawTrending.length >= PAGE_SIZE,
      rwa: rwaPage.hasMore,
      vetted: rawPools.length >= PAGE_SIZE,
    },
    items: [...trendingMemes, ...tokenizedRwas, ...vettedPools],
    endpointsUsed: [...rwaPage.statuses, poolsRes.status, trendingRes.status],
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  });
});

const ALLOWED_RULE_TYPES = new Set([
  'LP_DROP_PCT',
  'PRICE_BELOW',
  'PRICE_ABOVE',
  'RWA_SPREAD_BELOW',
]);

/**
 * Reference price for an RWA spread rule, matched exactly like the inspect card
 * (rwaMatch.ts) so a spread the card shows is a spread Radar can fire on.
 */
async function getRadarReferencePrice(
  cg: CoinGeckoClient,
  markets: Record<string, unknown>[],
  mint: string,
  symbol: string,
  liquidityUsd: number | null
): Promise<number | null> {
  if (!Array.isArray(markets) || markets.length === 0) return null;
  const pinned = findRwaMarket(markets, { tokenAddress: mint, symbol: null, allowSymbolMatch: false });
  if (pinned) return rwaReferencePrice(pinned);
  const info = await cg.getTokenInfo(mint);
  const attr = asRecord(asRecord(info.data?.data)?.attributes);
  const coinId = typeof attr?.coingecko_coin_id === 'string' && attr.coingecko_coin_id.trim() ? attr.coingecko_coin_id : null;
  const verifiedListing = attr?.gt_verified === true || coinId !== null;
  const tokenSymbol = typeof attr?.symbol === 'string' && attr.symbol.trim() ? attr.symbol : symbol;
  return rwaReferencePrice(
    findRwaMarket(markets, {
      tokenAddress: mint,
      symbol: tokenSymbol,
      coinId,
      allowSymbolMatch: canMatchRwaBySymbol({ verifiedListing, liquidityUsd }),
    })
  );
}

app.post('/api/radar/check', async (c) => {
  const body = asRecord(await c.req.json().catch(() => null));
  const rulesRaw = Array.isArray(body?.rules) ? (body.rules as RadarRule[]) : [];

  if (rulesRaw.length === 0 || rulesRaw.length > 25) {
    return c.json(
      {
        error: 'INVALID_RULES',
        message: 'Provide between 1 and 25 radar rules.',
      },
      400
    );
  }

  for (const r of rulesRaw) {
    if (
      !r ||
      typeof r.id !== 'string' ||
      typeof r.tokenAddress !== 'string' ||
      !BASE58_REGEX.test(r.tokenAddress) ||
      typeof r.symbol !== 'string' ||
      !ALLOWED_RULE_TYPES.has(r.type) ||
      typeof r.threshold !== 'number' ||
      !Number.isFinite(r.threshold)
    ) {
      return c.json(
        {
          error: 'INVALID_RULE_FORMAT',
          message: 'One or more radar rules contain invalid tokenAddress, type, or threshold.',
        },
        400
      );
    }
  }

  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json(
      {
        error: 'COINGECKO_API_KEY_NOT_CONFIGURED',
        message: 'Backend proxy is missing COINGECKO_API_KEY secret.',
      },
      503
    );
  }

  const checkedAt = new Date().toISOString();
  const rwaMarketsRes = rulesRaw.some((rule) => rule.type === 'RWA_SPREAD_BELOW')
    ? await cg.getRwaMarkets() : null;

  const results: RadarCheckResult[] = await Promise.all(
    rulesRaw.map(async (rule) => {
      const poolsRes = await cg.getTokenPools(rule.tokenAddress);
      const poolsArr = Array.isArray(poolsRes.data?.data)
        ? (poolsRes.data.data as Array<Record<string, unknown>>)
        : [];
      const bestPool = selectDeepestPool(poolsArr);
      const currentPrice = extractPoolPriceForToken(bestPool, rule.tokenAddress);
      const currentLp = toFiniteNumber(asRecord(bestPool?.attributes)?.reserve_in_usd);

      let spreadPct: number | null = null;
      if (rule.type === 'RWA_SPREAD_BELOW') {
        const refPrice = await getRadarReferencePrice(
          cg,
          rwaMarketsRes?.data ?? [],
          rule.tokenAddress,
          rule.symbol,
          currentLp
        );
        spreadPct = computeSpread(currentPrice, refPrice).spreadPct;
      }

      // Threshold logic lives in alertRules.ts so it is unit-tested.
      const verdict = evaluateRadarRule(rule as RadarRuleLike, {
        price: currentPrice,
        liquidityUsd: currentLp,
        spreadPct,
      });

      return {
        ruleId: rule.id,
        tokenAddress: rule.tokenAddress,
        symbol: rule.symbol,
        triggered: verdict.triggered,
        currentValue: verdict.currentValue,
        message: verdict.message,
        checkedAt,
      };
    })
  );

  return c.json({
    results,
    attribution: COINGECKO_ATTRIBUTION,
    checkedAt,
  });
});

/**
 * Push registration + the scheduler entry point.
 *
 * Cloudflare Pages Functions cannot hold a cron trigger, so an external
 * scheduler calls `/api/watch/scan` with `x-cron-secret`. Without WATCH_KV the
 * endpoints answer 503 rather than silently dropping registrations.
 */
app.post('/api/watch/register', async (c) => {
  const kv = c.env.WATCH_KV;
  if (!kv) {
    return c.json(
      { error: 'WATCH_STORE_NOT_CONFIGURED', message: 'Push registrations need the WATCH_KV binding.' },
      503
    );
  }
  const body = asRecord(await c.req.json().catch(() => null));
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!isValidExpoToken(token)) {
    return c.json({ error: 'INVALID_PUSH_TOKEN', message: 'Expected an Expo push token.' }, 400);
  }
  const rules = sanitiseRules(body?.rules);
  if (rules.length === 0) {
    await deleteRegistration(kv, token);
    return c.json({ registered: false, rules: 0 });
  }
  const saved = await saveRegistration(kv, token, rules, new Date());
  return c.json({ registered: true, rules: saved.rules.length, updatedAt: saved.updatedAt });
});

app.delete('/api/watch/register', async (c) => {
  const kv = c.env.WATCH_KV;
  if (!kv) return c.json({ error: 'WATCH_STORE_NOT_CONFIGURED' }, 503);
  const token = (c.req.query('token') ?? '').trim();
  if (!isValidExpoToken(token)) {
    return c.json({ error: 'INVALID_PUSH_TOKEN' }, 400);
  }
  await deleteRegistration(kv, token);
  return c.json({ registered: false });
});

/**
 * Upstream fetches one scan may spend on pool lookups. Cloudflare's free plan
 * allows 50 subrequests per invocation and pushes and info lookups need some of
 * that, so when more mints are watched than this, each run takes the next
 * window of mints (rotating by run) and every mint is still covered within a
 * few runs.
 */
const MAX_SCAN_ADDRESSES = 30;
/** Expo accepts up to 100 messages per push request. */
const EXPO_BATCH_SIZE = 100;

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Which window of watched mints this run covers. */
export function scanWindow<T>(items: readonly T[], max: number, run: number): T[] {
  if (items.length <= max) return [...items];
  const windows = Math.ceil(items.length / max);
  const start = (((run % windows) + windows) % windows) * max;
  return items.slice(start, start + max);
}

app.post('/api/watch/scan', async (c) => {
  const secret = c.env.CRON_SECRET;
  if (!secret) {
    return c.json({ error: 'SCAN_NOT_CONFIGURED', message: 'CRON_SECRET is not set.' }, 503);
  }
  if (!constantTimeEqual(c.req.header('x-cron-secret') ?? '', secret)) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const kv = c.env.WATCH_KV;
  if (!kv) {
    return c.json({ error: 'WATCH_STORE_NOT_CONFIGURED' }, 503);
  }
  const cg = getCoinGeckoClient(c.env);
  if (!cg.isConfigured()) {
    return c.json({ error: 'COINGECKO_API_KEY_NOT_CONFIGURED' }, 503);
  }

  const registrations = await listRegistrations(kv);
  const diagnostics = {
    evaluated: 0, unavailable: 0, triggered: 0, suppressedByCooldown: 0,
    poolLookupFailures: 0, rwaMarketLookupFailed: false, deferred: 0, unregistered: 0,
  };

  // One pool and reference read per mint, shared by all matching watchers.
  const allRules = registrations.flatMap((reg) => reg.rules);
  const allAddresses = [...new Set(allRules.map((rule) => rule.tokenAddress))].sort();
  const addresses = scanWindow(allAddresses, MAX_SCAN_ADDRESSES, Math.floor(Date.now() / 300_000));
  const inWindow = new Set(addresses);
  const spreadSymbol = new Map<string, string>();
  for (const rule of allRules) {
    if (rule.type === 'RWA_SPREAD_BELOW' && inWindow.has(rule.tokenAddress)) spreadSymbol.set(rule.tokenAddress, rule.symbol);
  }
  const rwaMarketsRes = spreadSymbol.size ? await cg.getRwaMarkets() : null;
  diagnostics.rwaMarketLookupFailed = rwaMarketsRes?.status.ok === false;
  const rwaReferencePrices = new Map<string, number | null>();

  const signals = new Map<string, { price: number | null; liquidityUsd: number | null }>();
  for (const address of addresses) {
    const poolsRes = await cg.getTokenPools(address);
    if (!poolsRes.status.ok) diagnostics.poolLookupFailures += 1;
    const poolsArr = Array.isArray(poolsRes.data?.data)
      ? (poolsRes.data.data as Array<Record<string, unknown>>)
      : [];
    const bestPool = selectDeepestPool(poolsArr);
    const signal = {
      price: extractPoolPriceForToken(bestPool, address),
      liquidityUsd: toFiniteNumber(asRecord(bestPool?.attributes)?.reserve_in_usd),
    };
    signals.set(address, signal);
    const symbol = spreadSymbol.get(address);
    if (symbol !== undefined) {
      rwaReferencePrices.set(
        address,
        await getRadarReferencePrice(cg, rwaMarketsRes?.data ?? [], address, symbol, signal.liquidityUsd)
      );
    }
  }

  const checkedAt = new Date().toISOString();
  let ruleCount = 0;
  const outbox: Array<{ token: string; alert: FiredAlert }> = [];
  for (const registration of registrations) {
    const token = registration.expoPushToken;
    for (const rule of registration.rules) {
      ruleCount += 1;
      if (!inWindow.has(rule.tokenAddress)) {
        diagnostics.deferred += 1;
        continue;
      }
      const signal = signals.get(rule.tokenAddress) ?? { price: null, liquidityUsd: null };
      const spreadPct = rule.type === 'RWA_SPREAD_BELOW'
        ? computeSpread(signal.price, rwaReferencePrices.get(rule.tokenAddress) ?? null).spreadPct
        : null;
      const hasInput = rule.type === 'RWA_SPREAD_BELOW' ? spreadPct !== null
        : rule.type === 'LP_DROP_PCT' ? signal.liquidityUsd !== null && (rule.baselineLiquidityUsd ?? 0) > 0
        : signal.price !== null;
      if (!hasInput) {
        diagnostics.unavailable += 1;
        continue;
      }
      diagnostics.evaluated += 1;
      const verdict = evaluateRadarRule(rule, {
        price: signal.price,
        liquidityUsd: signal.liquidityUsd,
        spreadPct,
      });
      if (!verdict.triggered) continue;
      diagnostics.triggered += 1;
      if (await kv.get(pushCooldownKey(token, rule.id))) {
        diagnostics.suppressedByCooldown += 1;
        continue;
      }
      outbox.push({
        token,
        alert: { ruleId: rule.id, symbol: rule.symbol, tokenAddress: rule.tokenAddress, message: verdict.message },
      });
    }
  }

  // Every user's alerts go out in shared batches instead of one request each.
  let pushed = 0;
  let rejected = 0;
  const deadTokens = new Set<string>();
  for (let i = 0; i < outbox.length; i += EXPO_BATCH_SIZE) {
    const batch = outbox.slice(i, i + EXPO_BATCH_SIZE);
    const messages = batch.flatMap(({ token, alert }) => buildPushMessages(token, [alert]));
    const tickets = await sendExpoPushTickets(messages, c.env.EXPO_ACCESS_TOKEN);
    for (let j = 0; j < batch.length; j += 1) {
      const ticket = tickets[j];
      if (ticket?.ok) {
        pushed += 1;
        await kv.put(pushCooldownKey(batch[j].token, batch[j].alert.ruleId), checkedAt, {
          expirationTtl: PUSH_COOLDOWN_SECONDS,
        });
      } else {
        rejected += 1;
        if (ticket?.deviceNotRegistered) deadTokens.add(batch[j].token);
      }
    }
  }
  // An uninstalled app never unregisters itself; Expo tells us instead.
  for (const token of deadTokens) {
    await deleteRegistration(kv, token);
    diagnostics.unregistered += 1;
  }

  return c.json({
    users: registrations.length,
    rules: ruleCount,
    mints: allAddresses.length,
    scannedMints: addresses.length,
    ...diagnostics,
    pushed,
    rejected,
    checkedAt,
  });
});

// Solana dApp Store required legal pages
app.get('/privacy', (c) => {
  return c.html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>TapCheck Privacy Policy</title></head>
<body style="font-family:system-ui;max-width:720px;margin:40px auto;padding:0 16px;background:#0B0E14;color:#E6EDF3">
<h1>TapCheck Privacy Policy</h1>
<p>TapCheck does not collect private keys, seed phrases, or personal identity data. TapCheck never asks your wallet to sign a message or a transaction: Mobile Wallet Adapter / Seeker Connect is used only to share your public Solana address with the app.</p>
<p>Public Solana addresses and token contract addresses you inspect are sent to the TapCheck proxy solely to fetch public market, liquidity, and PnL data from CoinGecko API and Solana RPC.</p>
<p>Watchlist rules are stored locally. When closed-app alerts are configured and you allow notifications, the TapCheck server stores the active alert rules and an Expo push token to deliver those alerts. Removing all rules while push is connected removes the server registration.</p>
<p>If the app hits an error, it may send an anonymous error report (the error name and message, capped in length, and the platform). Reports contain no wallet address, device identifier, or account data.</p>
</body></html>`);
});

app.get('/terms', (c) => {
  return c.html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>TapCheck Terms of Service</title></head>
<body style="font-family:system-ui;max-width:720px;margin:40px auto;padding:0 16px;background:#0B0E14;color:#E6EDF3">
<h1>TapCheck Terms of Service</h1>
<p>TapCheck provides informational onchain safety metrics, RWA spread estimates, and wallet analytics powered by CoinGecko API data. Risk scores and verdicts are computed by TapCheck and are not financial advice or official CoinGecko ratings.</p>
<p>You are solely responsible for verifying any transaction before signing it in your wallet.</p>
</body></html>`);
});

export default app;
