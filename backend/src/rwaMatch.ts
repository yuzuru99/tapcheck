/**
 * Matching a Solana token to its CoinGecko RWA reference market.
 *
 * The inspect card and Radar must agree on which reference price a tokenised
 * stock is measured against, otherwise the card shows a spread that a Radar
 * rule can never fire on. Both call this one function.
 *
 * Order of trust:
 * 1. A market whose `platforms.solana` is exactly this mint.
 * 2. A market whose id is this token's CoinGecko coin id.
 * 3. A symbol match (`NVDAx` → `nvdax` or `nvda`), only when the caller has
 *    vouched for the token (verified listing or deep liquidity), because tickers
 *    are trivially spoofed by scam mints.
 */

export type RwaMarket = Record<string, unknown>;

export interface RwaMatchInput {
  tokenAddress: string;
  symbol: string | null;
  coinId?: string | null;
  allowSymbolMatch: boolean;
}

/** Liquidity at which an unverified token may be matched to an RWA by ticker. */
export const RWA_SYMBOL_MATCH_MIN_LIQUIDITY_USD = 100_000;

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function finite(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function solanaMint(market: RwaMarket): string {
  const mint = asRecord(market.platforms)?.solana;
  return typeof mint === 'string' ? mint : '';
}

export function findRwaMarket(markets: readonly RwaMarket[] | null | undefined, input: RwaMatchInput): RwaMarket | null {
  if (!Array.isArray(markets) || markets.length === 0) return null;

  const byMint = markets.find((market) => solanaMint(market) === input.tokenAddress);
  if (byMint) return byMint;

  const symLower = input.symbol?.trim().toLowerCase() ?? '';
  if (input.allowSymbolMatch && symLower && symLower !== 'unknown') {
    const symStripped = symLower.replace(/(x|on|b)$/, '');
    const candidates = markets.filter((market) => {
      const itemSym = typeof market.symbol === 'string' ? market.symbol.toLowerCase() : '';
      return itemSym.length > 0 && (itemSym === symLower || (symLower !== symStripped && itemSym === symStripped));
    });
    // List order is CoinGecko's ranking; keep it so the card keeps its current reference.
    if (candidates[0]) return candidates[0];
  }

  // Last resort: the token's own CoinGecko id, for markets that are not pinned to another mint.
  const coinId = input.coinId?.trim();
  if (coinId) {
    const byId = markets.find((market) => market.id === coinId && !solanaMint(market));
    if (byId) return byId;
  }
  return null;
}

export function rwaReferencePrice(market: RwaMarket | null): number | null {
  if (!market) return null;
  return finite(asRecord(market.tokenized_market_data)?.current_price) ?? finite(market.current_price);
}

/** Whether a token may be matched to an RWA market by ticker alone. */
export function canMatchRwaBySymbol(input: { verifiedListing: boolean; liquidityUsd: number | null }): boolean {
  return input.verifiedListing || (input.liquidityUsd !== null && input.liquidityUsd >= RWA_SYMBOL_MATCH_MIN_LIQUIDITY_USD);
}
