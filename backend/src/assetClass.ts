/** Coarse asset class derived from CoinGecko categories. */
export type AssetClass = 'STABLE' | 'LST' | 'RWA' | 'MEME' | 'DEFI' | null;

const CATEGORY_PATTERNS: Array<{ cls: Exclude<AssetClass, null>; re: RegExp }> = [
  { cls: 'STABLE', re: /stablecoin|stable coin/i },
  { cls: 'LST', re: /liquid staking|staked|restaking|re-staking/i },
  { cls: 'RWA', re: /tokeni[sz]ed (stock|equit|asset)|real world asset|\brwa\b/i },
  { cls: 'MEME', re: /meme|doge|pepe|cat|frog|animal|pump\.fun/i },
  {
    cls: 'DEFI',
    re: /decentrali[sz]ed exchange|decentrali[sz]ed finance|\bdex\b|\bdefi\b|liquidity|perpetual|lending|yield|vault|staking/i,
  },
];

/** First matching class wins, ordered from most to least specific. */
export function assetClassFromCategories(categories: string[] | null | undefined): AssetClass {
  if (!categories || categories.length === 0) return null;
  for (const { cls, re } of CATEGORY_PATTERNS) {
    if (categories.some((c) => re.test(c))) return cls;
  }
  return null;
}

export function isIssuerBackedClass(cls: AssetClass): boolean {
  return cls === 'STABLE' || cls === 'LST';
}
