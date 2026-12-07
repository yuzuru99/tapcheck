import { KNOWN_ISSUER_MANAGED_MINTS } from './riskEngine.js';

/**
 * How a wallet holding is labelled in the app.
 *
 * SAFE    – issuer-managed (native SOL, stables, wSOL, SKR): verified backing.
 * RWA     – tokenised equity (symbol ends in "x" and CoinGecko indexes it).
 * MEME    – CoinGecko indexes it and its categories say meme.
 * TRACKED – CoinGecko indexes it (has a coin id) but it is not a meme.
 * WATCH   – no coin id / no market data: unindexed long-tail mint.
 */
export type HoldingRiskTag = 'SAFE' | 'RWA' | 'MEME' | 'TRACKED' | 'WATCH';

export interface HoldingClassificationInput {
  address: string;
  symbol: string;
  /** CoinGecko coin id when known (onchain payload or the multi-token lookup). */
  coinId: string | null;
  valueUsd: number;
  /** Category names from /coins/{id}, when we managed to fetch them. */
  categories: string[] | null;
}

const NATIVE_SOL = '11111111111111111111111111111111';
/** Native SOL uses the system program id as its mint address. */
export const NATIVE_SOL_ADDRESS = NATIVE_SOL;
const MEME_PATTERN = /meme|memecoin|doge|pepe|cat|frog|animal|pump\.fun/i;

export function isIssuerManaged(address: string): boolean {
  return address === NATIVE_SOL || KNOWN_ISSUER_MANAGED_MINTS.has(address);
}

export function isMemeCategory(categories: string[] | null): boolean {
  if (!categories || categories.length === 0) return false;
  return categories.some((c) => MEME_PATTERN.test(c));
}

export function classifyHolding(input: HoldingClassificationInput): HoldingRiskTag {
  const { address, symbol, coinId, valueUsd, categories } = input;

  // Tokenised equity: issuer-backed claim on a real stock. Checked before the
  // issuer list because RWAs use their own xStocks issuer set.
  if (coinId !== null && /[xX]$/.test(symbol) && valueUsd > 0) return 'RWA';

  if (isIssuerManaged(address)) return 'SAFE';

  if (coinId === null) return 'WATCH';

  if (isMemeCategory(categories)) return 'MEME';

  return 'TRACKED';
}
