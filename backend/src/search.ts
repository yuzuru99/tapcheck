type PoolLike = Record<string, unknown>;

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function toFiniteNumber(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** "JUP / SOL" -> "JUP"; "JupUSD / USDC" -> "JupUSD". */
export function poolBaseSymbol(pool: PoolLike | null): string | null {
  const name = asRecord(pool?.attributes)?.name;
  if (typeof name !== 'string') return null;
  const base = name.split('/')[0]?.trim();
  return base ? base : null;
}

export interface TokenMeta {
  symbol?: string | null;
  coinId?: string | null;
  fdvUsd?: number | null;
}

function rankOf(pool: PoolLike, wanted: string): number {
  const symbol = poolBaseSymbol(pool)?.toLowerCase() ?? '';
  if (symbol === wanted) return 3;
  if (symbol.startsWith(wanted) || wanted.startsWith(symbol)) return 2;
  return 1;
}

/** Pools sorted: exact base-symbol match first, then prefix, then depth. */
export function rankPools<T extends PoolLike>(pools: T[], query: string): T[] {
  const wanted = query.trim().toLowerCase();
  const reserveOf = (p: PoolLike) => toFiniteNumber(asRecord(p.attributes)?.reserve_in_usd) ?? 0;
  return [...pools]
    .map((pool) => ({ pool, rank: rankOf(pool, wanted), reserve: reserveOf(pool) }))
    .sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : b.reserve - a.reserve))
    .map((entry) => entry.pool);
}

/** First ranked pool — kept for callers that only need a pool. */
export function selectSearchPool<T extends PoolLike>(pools: T[], query: string): T | null {
  const ranked = rankPools(pools, query);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * Picks the mint to inspect when several pools share a ticker.
 *
 * Tickers are squatted: impostor mints use vanity addresses and deep fake
 * pools, so pool depth alone is not trustworthy. The CoinGecko-indexed mint
 * with the largest market cap wins; unindexed mints are the fallback only when
 * nothing else matches.
 */
export function chooseIndexedMint(
  rankedPools: PoolLike[],
  metaByMint: Map<string, TokenMeta>,
  query: string
): string | null {
  const wanted = query.trim().toLowerCase();
  const seen = new Set<string>();
  let best: { mint: string; score: number; fdv: number } | null = null;

  for (const pool of rankedPools) {
    const rel = asRecord(pool.relationships) as Record<string, unknown> | null;
    const baseData = asRecord(asRecord(rel?.base_token)?.data);
    const rawId = typeof baseData?.id === 'string' ? baseData.id : '';
    const mint = rawId.replace(/^solana_/, '');
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);

    const meta = metaByMint.get(mint);
    const symbol = (meta?.symbol ?? poolBaseSymbol(pool) ?? '').toLowerCase();
    const symbolMatch = symbol === wanted ? 2 : symbol.startsWith(wanted) ? 1 : 0;
    const indexed = meta?.coinId ? 2 : 0;
    const fdv = typeof meta?.fdvUsd === 'number' && Number.isFinite(meta.fdvUsd) ? meta.fdvUsd : 0;
    const score = symbolMatch * 10 + indexed;

    if (!best || score > best.score || (score === best.score && fdv > best.fdv)) {
      best = { mint, score, fdv };
    }
  }

  return best?.mint ?? null;
}
