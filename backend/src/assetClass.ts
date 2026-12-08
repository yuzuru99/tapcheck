/**
 * Generic asset-class classification.
 *
 * Every token is described by signals we already fetch (CoinGecko categories,
 * symbol/name, price, pool age) and the risk model is chosen from the derived
 * class — no per-token special cases.
 */

export type AssetClass = 'STABLE' | 'LST' | 'WRAPPED' | 'RWA' | 'DEFI' | 'MEME' | 'UNKNOWN';

export type Launchpad = 'pump.fun' | 'letsbonk';

/**
 * Which launchpad a token came from, based on CoinGecko's ecosystem categories
 * and (as a fallback) the mint suffix that pump.fun-style factories append.
 */
export function deriveLaunchpad(categories: string[] | null | undefined, mint?: string | null): Launchpad | null {
  const joined = (categories ?? []).join(' ').toLowerCase();
  if (joined.includes('pump.fun')) return 'pump.fun';
  if (joined.includes('letsbonk') || joined.includes("let's bonk")) return 'letsbonk';
  if (mint) {
    if (/pump$/.test(mint)) return 'pump.fun';
    if (/bonk$/.test(mint) && mint.length > 40) return 'letsbonk';
  }
  return null;
}

export interface AssetSignals {
  categories?: string[] | null;
  symbol?: string | null;
  name?: string | null;
  priceUsd?: number | null;
  poolAgeMinutes?: number | null;
}

/** Category keywords, most specific first. */
const CATEGORY_PATTERNS: Array<{ cls: Exclude<AssetClass, 'UNKNOWN'>; re: RegExp }> = [
  { cls: 'STABLE', re: /stablecoin|stable coin|fiat-backed|asset-backed/i },
  { cls: 'LST', re: /liquid staking|liquid staking tokens|staked|restaking|re-staking/i },
  { cls: 'WRAPPED', re: /wrapped|bridged/i },
  { cls: 'RWA', re: /tokeni[sz]ed (stock|equit|asset|securit)|real world asset|\brwa\b/i },
  { cls: 'MEME', re: /meme|doge|pepe|cat|frog|animal|pump\.fun|shitpost/i },
  {
    cls: 'DEFI',
    re: /decentrali[sz]ed exchange|decentrali[sz]ed finance|\bdex\b|\bdefi\b|liquidity|perpetual|lending|yield|vault|staking|oracle|infrastructure/i,
  },
];

const STABLE_SYMBOL = /usd|^dai$|dai$/i;
const STABLE_NAME = /\b(usd|stable)\b/i;
const WRAPPED_SYMBOL = /^w(sol|eth|btc|matic|avax)$/i;
const LST_SUFFIX = /(sol|eth|dot|atom|avax)$/i;
const LST_MARKER = /^(st|rt|m|b|h|jito|jup|inf|cb|liquid|ankr|sfrx)/i;

/** Category pass — null means "categories said nothing useful". */
export function assetClassFromCategories(categories: string[] | null | undefined): AssetClass | null {
  if (!categories || categories.length === 0) return null;
  for (const { cls, re } of CATEGORY_PATTERNS) {
    if (categories.some((c) => re.test(c))) return cls;
  }
  return null;
}

export function isIssuerBackedClass(cls: AssetClass | null): boolean {
  return cls === 'STABLE' || cls === 'LST' || cls === 'WRAPPED';
}

/** Symbol looks like tokenised equity: NVDAx, TSLAx, SPYx. */
function looksLikeTokenisedEquity(symbol: string): boolean {
  return /^[A-Z]{2,6}x$/.test(symbol);
}

/** JitoSOL, mSOL, stETH, rETH, cbETH, jupSOL — single-token staking derivatives. */
function looksLikeLiquidStaking(symbol: string): boolean {
  if (!symbol || symbol.length < 4) return false;
  const upper = symbol.toUpperCase();
  if (upper === 'SOL' || upper === 'ETH') return false;
  if (!LST_SUFFIX.test(symbol)) return false;
  return LST_MARKER.test(symbol);
}

/**
 * Derives the asset class in three passes: CoinGecko categories, then
 * symbol/name conventions, then a price-peg heuristic for unindexed stables.
 * Without categories the old code implicitly treated everything as a memecoin,
 * which is what produced wrong verdicts for stables, LSTs and DeFi tokens.
 */
export function deriveAssetClass(signals: AssetSignals): AssetClass {
  const fromCategories = assetClassFromCategories(signals.categories);
  if (fromCategories) return fromCategories;

  const symbol = (signals.symbol ?? '').trim();
  const name = (signals.name ?? '').trim();

  if (looksLikeTokenisedEquity(symbol)) return 'RWA';
  if (WRAPPED_SYMBOL.test(symbol) || /wrapped/i.test(name)) return 'WRAPPED';
  if (STABLE_SYMBOL.test(symbol) || STABLE_NAME.test(name)) return 'STABLE';
  if (looksLikeLiquidStaking(symbol) || /liquid staking|staked/i.test(name)) return 'LST';

  // Price-peg fallback: a long-lived pool trading at $1 is a stablecoin even
  // when CoinGecko has no categories. The age gate keeps $1 memecoins out.
  const price = signals.priceUsd;
  const age = signals.poolAgeMinutes;
  if (
    typeof price === 'number' &&
    Number.isFinite(price) &&
    price >= 0.97 &&
    price <= 1.03 &&
    typeof age === 'number' &&
    age > 30 * 24 * 60
  ) {
    return 'STABLE';
  }

  return 'UNKNOWN';
}
