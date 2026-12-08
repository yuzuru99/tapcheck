/**
 * Maps CoinGecko `/coins/{id}` into the compact market block the card shows.
 *
 * The onchain endpoints give price, liquidity and volume for the Solana pool;
 * market cap, the 1h move and the all-time high only exist on the coin endpoint.
 */

export interface MarketSnapshot {
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  athUsd: number | null;
  athChangePct: number | null;
  athDate: string | null;
  fdvUsd: number | null;
}

export const EMPTY_MARKET: MarketSnapshot = {
  marketCapUsd: null,
  volume24hUsd: null,
  change1hPct: null,
  change24hPct: null,
  athUsd: null,
  athChangePct: null,
  athDate: null,
  fdvUsd: null,
};

function num(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Extracts the card fields; anything missing stays null instead of guessing. */
export function parseMarketSnapshot(raw: unknown): MarketSnapshot {
  const coin = record(raw);
  const md = record(coin?.market_data);
  if (!md) return { ...EMPTY_MARKET };

  const usd = (field: unknown) => num(record(field)?.usd);

  return {
    marketCapUsd: usd(md.market_cap),
    volume24hUsd: usd(md.total_volume),
    change1hPct: num(record(md.price_change_percentage_1h_in_currency)?.usd),
    change24hPct: num(md.price_change_percentage_24h),
    athUsd: usd(md.ath),
    athChangePct: num(record(md.ath_change_percentage)?.usd),
    athDate: typeof record(md.ath_date)?.usd === 'string' ? (record(md.ath_date)?.usd as string) : null,
    fdvUsd: usd(md.fully_diluted_valuation),
  };
}

/** True when nothing useful came back, so callers can skip the block entirely. */
export function isEmptyMarket(snapshot: MarketSnapshot): boolean {
  return Object.values(snapshot).every((value) => value === null);
}
