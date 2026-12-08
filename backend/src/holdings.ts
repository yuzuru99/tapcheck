import { assetClassFromCategories, type AssetClass } from './assetClass.js';
import { KNOWN_ISSUER_MANAGED_MINTS } from './riskEngine.js';

/**
 * How a wallet holding is labelled in the app.
 *
 * SAFE    – issuer-managed (native SOL, stables, LSTs, wSOL, SKR): verified backing.
 * RWA     – tokenised equity (symbol ends in "x" and CoinGecko indexes it).
 * MEME    – CoinGecko indexes it and its categories say meme.
 * DEFI    – DEX / lending / yield / staking protocol token.
 * TRACKED – CoinGecko indexes it but no class matched.
 * WATCH   – no coin id / no market data: unindexed long-tail mint.
 */
export type HoldingRiskTag = 'SAFE' | 'RWA' | 'MEME' | 'DEFI' | 'TRACKED' | 'WATCH';

export type { AssetClass };
export { assetClassFromCategories };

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

export function isIssuerManaged(address: string): boolean {
  return address === NATIVE_SOL || KNOWN_ISSUER_MANAGED_MINTS.has(address);
}

export function isMemeCategory(categories: string[] | null): boolean {
  return assetClassFromCategories(categories) === 'MEME';
}

export function isIssuerBackedCategories(categories: string[] | null): boolean {
  const cls = assetClassFromCategories(categories);
  return cls === 'STABLE' || cls === 'LST';
}

export function classifyHolding(input: HoldingClassificationInput): HoldingRiskTag {
  const { address, symbol, coinId, valueUsd, categories } = input;

  // Tokenised equity: issuer-backed claim on a real stock. Checked before the
  // issuer list because RWAs use their own xStocks issuer set.
  if (coinId !== null && /[xX]$/.test(symbol) && valueUsd > 0) return 'RWA';

  // Issuer-managed instruments: native SOL, stables, LSTs, wSOL/SKR.
  if (isIssuerManaged(address) || isIssuerBackedCategories(categories)) return 'SAFE';

  if (coinId === null) return 'WATCH';

  const assetClass = assetClassFromCategories(categories);
  if (assetClass === 'MEME') return 'MEME';
  if (assetClass === 'DEFI') return 'DEFI';
  if (assetClass === 'RWA') return 'RWA';

  return 'TRACKED';
}
