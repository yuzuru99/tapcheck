/**
 * Generic asset-class classification.
 *
 * Every token is described by signals we already fetch (CoinGecko categories,
 * symbol/name, price, pool age) and the risk model is chosen from the derived
 * class — no per-token special cases.
 */

export type AssetClass = 'STABLE' | 'LST' | 'WRAPPED' | 'RWA' | 'DEFI' | 'MEME' | 'OTHER' | 'UNKNOWN';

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

/**
 * CoinGecko category names, matched as whole names instead of fuzzy regexes.
 *
 * Fuzzy matching on category text is what mislabelled tokens: `Pump.fun
 * Ecosystem` (a launchpad tag) matched /pump.fun/ and turned an AI token into a
 * "meme". Names are normalised to lowercase and compared against these sets.
 */
const CATEGORY_SETS: Array<{ cls: AssetClass; names: string[]; prefixes?: string[] }> = [
  {
    cls: 'STABLE',
    names: [
      'stablecoins',
      'stablecoin',
      'usd stablecoin',
      'eur stablecoin',
      'fiat-backed stablecoin',
      'asset-backed stablecoin',
      'commodity-backed stablecoin',
    ],
  },
  {
    cls: 'LST',
    names: [
      'liquid staking tokens',
      'liquid staking',
      'liquid staked sol',
      'liquid restaking',
      'liquid restaking tokens',
      'restaking',
    ],
    prefixes: ['liquid staking', 'liquid restaking'],
  },
  {
    cls: 'WRAPPED',
    names: ['wrapped-tokens', 'wrapped tokens', 'bridged tokens', 'bridged-tokens'],
    prefixes: ['wrapped', 'bridged'],
  },
  {
    cls: 'RWA',
    names: [
      'tokenized stocks',
      'tokenised stocks',
      'tokenized assets',
      'tokenised assets',
      'tokenized securities',
      'tokenized commodities',
      'real world assets (rwa)',
      'real world assets',
      'rwa',
    ],
    prefixes: ['tokenized stock', 'tokenised stock', 'real world asset'],
  },
  {
    cls: 'MEME',
    names: ['meme', 'meme tokens', 'meme coin', 'memecoins', 'solana meme', 'base meme', 'ethereum meme'],
    prefixes: ['meme'],
  },
  {
    cls: 'DEFI',
    names: [
      'decentralized exchange (dex)',
      'decentralized finance (defi)',
      'exchange-based tokens',
      'automated market maker (amm)',
      'lending/borrowing',
      'lending & borrowing',
      'yield farming',
      'yield aggregator',
      'perpetuals',
      'perpetual futures',
      'derivatives',
      'oracle',
      'launchpad',
      'decentralized derivatives',
      'liquid staking protocol',
    ],
    prefixes: ['decentralized exchange', 'decentralized finance', 'automated market maker'],
  },
];

const STABLE_SYMBOL = /usd|^dai$|dai$/i;
const STABLE_NAME = /(usd|stable)/i;
const WRAPPED_SYMBOL = /^w(sol|eth|btc|matic|avax)$/i;
const LST_SUFFIX = /(sol|eth|dot|atom|avax)$/i;
const LST_MARKER = /^(st|rt|m|b|h|jito|jup|inf|cb|liquid|ankr|sfrx)/i;

function normaliseCategory(category: string): string {
  return category.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Category pass — null means "CoinGecko said nothing classifiable". */
export function assetClassFromCategories(categories: string[] | null | undefined): AssetClass | null {
  if (!categories || categories.length === 0) return null;
  const normalised = categories.map(normaliseCategory);
  for (const { cls, names, prefixes } of CATEGORY_SETS) {
    for (const category of normalised) {
      if (names.includes(category)) return cls;
      if (prefixes?.some((prefix) => category.startsWith(prefix))) return cls;
    }
  }
  return null;
}

/**
 * Human label taken straight from CoinGecko's own taxonomy, used when the asset
 * does not fall into a risk class: "Artificial Intelligence (AI)" -> AI.
 * Chain-ecosystem tags are skipped because they say where, not what.
 */
export function deriveCategoryLabel(categories: string[] | null | undefined): string | null {
  if (!categories || categories.length === 0) return null;
  const preferred =
    categories.find((c) => !/ecosystem$/i.test(c.trim())) ??
    categories[0] ??
    null;
  if (!preferred) return null;
  const acronym = preferred.match(/\(([A-Za-z]{2,5})\)/);
  const label = (acronym ? acronym[1] : preferred.replace(/\(.*?\)/g, ''))
    .replace(/\s+ecosystem$/i, '')
    .trim();
  if (!label) return null;
  return label.length > 16 ? label.slice(0, 16) : label.toUpperCase();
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

  // CoinGecko categorised the token, just not into a risk class (AI, gaming,
  // NFTs, SocialFi). Trust the data instead of guessing from the ticker.
  if (signals.categories && signals.categories.length > 0) return 'OTHER';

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
