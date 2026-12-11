import { deriveAssetClass, isIssuerBackedClass, type AssetClass } from './assetClass.js';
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

export interface HoldingClassificationInput {
  address: string;
  symbol: string;
  name?: string | null;
  /** CoinGecko coin id when known (onchain payload or the multi-token lookup). */
  coinId: string | null;
  valueUsd: number;
  priceUsd?: number | null;
  poolAgeMinutes?: number | null;
  /** Category names from /coins/{id}, when we managed to fetch them. */
  categories: string[] | null;
}

const NATIVE_SOL = '11111111111111111111111111111111';
/** Native SOL uses the system program id as its mint address. */
export const NATIVE_SOL_ADDRESS = NATIVE_SOL;
/** The SPL mint that represents SOL on DEXes; native SOL is inspected as this. */
export const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

export function isIssuerManaged(address: string): boolean {
  return address === NATIVE_SOL || KNOWN_ISSUER_MANAGED_MINTS.has(address);
}

export function isMemeCategory(categories: string[] | null): boolean {
  return deriveAssetClass({ categories }) === 'MEME';
}

export function isIssuerBackedCategories(categories: string[] | null): boolean {
  return isIssuerBackedClass(deriveAssetClass({ categories }));
}

export function classifyHolding(input: HoldingClassificationInput): HoldingRiskTag {
  const { address, symbol, name, coinId, valueUsd, priceUsd, poolAgeMinutes, categories } = input;

  // Class comes from categories first, then symbol conventions (xStock, USD,
  // JitoSOL-style) and finally the price peg, so new assets need no hardcoded
  // mint entry.
  const assetClass = deriveAssetClass({ categories, symbol, name, priceUsd, poolAgeMinutes });

  // Tokenised equity: issuer-backed claim on a real stock.
  if (assetClass === 'RWA' && valueUsd > 0) return 'RWA';

  // Issuer-managed instruments: native SOL, stables, LSTs, wrapped, wSOL/SKR.
  if (isIssuerManaged(address) || isIssuerBackedClass(assetClass)) return 'SAFE';

  switch (assetClass) {
    case 'MEME':
      return 'MEME';
    case 'DEFI':
      return 'DEFI';
    case 'RWA':
      return 'RWA';
    default:
      return coinId === null ? 'WATCH' : 'TRACKED';
  }
}
