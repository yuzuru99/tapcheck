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

/**
 * Picks the search hit that best answers a ticker query.
 *
 * Sorting purely by pool depth picks JupUSD when you search "JUP", because the
 * JUP/USD pair holds far more liquidity than JUP/SOL. Exact base-symbol match
 * wins first, then a prefix match, and only then pool depth.
 */
export function selectSearchPool<T extends PoolLike>(pools: T[], query: string): T | null {
  if (pools.length === 0) return null;

  const wanted = query.trim().toLowerCase();
  const reserveOf = (p: PoolLike) => toFiniteNumber(asRecord(p.attributes)?.reserve_in_usd) ?? 0;

  const ranked = pools.map((pool) => {
    const symbol = poolBaseSymbol(pool)?.toLowerCase() ?? '';
    const rank =
      symbol === wanted ? 3 : symbol.startsWith(wanted) || wanted.startsWith(symbol) ? 2 : 1;
    return { pool, rank, reserve: reserveOf(pool) };
  });

  ranked.sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : b.reserve - a.reserve));
  return ranked[0].pool;
}
