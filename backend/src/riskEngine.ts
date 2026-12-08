import { deriveAssetClass, isIssuerBackedClass } from './assetClass.js';
import type {
  BundleSignalSummary,
  RiskAssessment,
  RwaSpreadMetrics,
  SpreadStatus,
  TokenSecurityMetrics,
} from './types.js';

export const KNOWN_ISSUER_MANAGED_MINTS = new Set<string>([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  'So11111111111111111111111111111111111111112', // wSOL
  'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3', // SKR
]);

export const TAPCHECK_MODEL_DISCLAIMER =
  'Risk score, spread labels, and verdicts are computed by TapCheck from CoinGecko API data and are not official CoinGecko ratings.';

export function computeSpread(
  solanaPoolPriceUsd: number | null,
  referencePriceUsd: number | null
): { spreadPct: number | null; status: SpreadStatus } {
  if (
    solanaPoolPriceUsd === null ||
    referencePriceUsd === null ||
    !Number.isFinite(solanaPoolPriceUsd) ||
    !Number.isFinite(referencePriceUsd) ||
    solanaPoolPriceUsd <= 0 ||
    referencePriceUsd <= 0
  ) {
    return { spreadPct: null, status: 'UNAVAILABLE' };
  }

  const rawPct = ((solanaPoolPriceUsd - referencePriceUsd) / referencePriceUsd) * 100;
  const spreadPct = Math.round(rawPct * 100) / 100;

  let status: SpreadStatus;
  if (spreadPct <= -0.5) {
    status = 'DISCOUNT';
  } else if (spreadPct <= 0.8) {
    status = 'FAIR';
  } else if (spreadPct <= 2.0) {
    status = 'SLIGHT_PREMIUM';
  } else {
    status = 'HIGH_PREMIUM';
  }

  return { spreadPct, status };
}

export function assessToken(params: {
  tokenAddress: string;
  security: TokenSecurityMetrics;
  rwa: RwaSpreadMetrics | null;
  bundle?: BundleSignalSummary | null;
  /** CoinGecko categories for this token, when we have them. */
  categories?: string[] | null;
  /** Symbol/name/price let us classify tokens CoinGecko hasn't categorised. */
  tokenSymbol?: string | null;
  tokenName?: string | null;
  priceUsd?: number | null;
}): RiskAssessment {
  const {
    tokenAddress,
    security,
    rwa,
    bundle = null,
    categories = null,
    tokenSymbol = null,
    tokenName = null,
    priceUsd = null,
  } = params;
  const isIssuerManaged = KNOWN_ISSUER_MANAGED_MINTS.has(tokenAddress);
  const isRwa = rwa !== null;
  const assetClass = deriveAssetClass({
    categories,
    symbol: tokenSymbol,
    name: tokenName,
    priceUsd,
    poolAgeMinutes: security.poolAgeMinutes,
  });
  // Stablecoins, LSTs and wrapped assets keep their authority keys on purpose;
  // scoring them with the memecoin model produced absurd "HIGH RISK" verdicts.
  const isIssuerBacked = isIssuerBackedClass(assetClass);
  const isTokenisedEquity = assetClass === 'RWA';

  // MODE A: RWA / Tokenized Stock or Verified Issuer-Managed Asset
  if (isRwa || isIssuerManaged || isIssuerBacked || isTokenisedEquity) {
    let score = 92;
    const reasons: string[] = [];

    if (isRwa) {
      reasons.push(`Identified as RWA / Tokenized Asset (${rwa.assetName}).`);
      if (security.mintAuthorityEnabled || security.freezeAuthorityEnabled) {
        reasons.push('Issuer-managed mint/freeze authority is standard for regulated RWA/stablecoins.');
      }
      if (rwa.spreadPct !== null) {
        if (rwa.status === 'HIGH_PREMIUM') {
          score -= 22;
          reasons.push(`Solana pool trades at +${rwa.spreadPct}% premium over reference market price.`);
        } else if (rwa.status === 'SLIGHT_PREMIUM') {
          score -= 10;
          reasons.push(`Solana pool has a mild +${rwa.spreadPct}% premium over reference price.`);
        } else if (rwa.status === 'DISCOUNT') {
          reasons.push(`Solana pool trades at ${rwa.spreadPct}% discount vs reference price.`);
        } else {
          reasons.push(`Solana pool spread (${rwa.spreadPct >= 0 ? '+' : ''}${rwa.spreadPct}%) is within fair range.`);
        }
      }
    } else {
      if (assetClass === 'STABLE') {
        reasons.push('Recognised as a stablecoin (CoinGecko category) — mint/freeze authority is expected.');
      } else if (assetClass === 'LST') {
        reasons.push('Recognised as a liquid-staking token (CoinGecko category) — issuer-managed supply.');
      } else if (assetClass === 'WRAPPED') {
        reasons.push('Recognised as a wrapped/bridged asset — supply is issuer-managed.');
      } else if (assetClass === 'RWA') {
        reasons.push('Recognised as tokenised equity (xStock-style symbol) — issuer-managed supply.');
      } else {
        reasons.push('Verified major or issuer-managed Solana asset.');
      }
      if (security.mintAuthorityEnabled || security.freezeAuthorityEnabled) {
        reasons.push('Issuer-managed authority detected (expected for this asset).');
      }
    }

    if (security.liquidityUsd !== null && security.liquidityUsd < 50_000) {
      score -= 20;
      reasons.push(`Thin Solana DEX liquidity ($${Math.round(security.liquidityUsd).toLocaleString()}).`);
    }

    const clamped = Math.max(0, Math.min(100, Math.round(score)));
    const hapticWarning =
      rwa?.status === 'HIGH_PREMIUM' ||
      (security.liquidityUsd !== null && security.liquidityUsd < 25_000);

    return {
      mode: 'RWA_FAIR_PRICE',
      verdict: 'ISSUER_MANAGED',
      score: clamped,
      hapticWarning,
      reasons,
      disclaimer: TAPCHECK_MODEL_DISCLAIMER,
    };
  }

  // MODE B: Long-Tail Solana Token Safety Model
  let score = 100;
  const reasons: string[] = [];

  if (security.mintAuthorityEnabled === true) {
    score -= 28;
    reasons.push('Mint authority is still ENABLED (supply can be inflated).');
  } else if (security.mintAuthorityEnabled === false) {
    reasons.push('Mint authority is disabled.');
  }

  if (security.freezeAuthorityEnabled === true) {
    score -= 24;
    reasons.push('Freeze authority is ENABLED (holder accounts can be frozen).');
  }

  const effectiveLp = security.totalReserveUsd ?? security.liquidityUsd;
  if (effectiveLp !== null) {
    if (effectiveLp < 10_000) {
      score -= 30;
      reasons.push(`Very low liquidity ($${Math.round(effectiveLp).toLocaleString()}).`);
    } else if (effectiveLp < 50_000) {
      score -= 15;
      reasons.push(`Shallow liquidity ($${Math.round(effectiveLp).toLocaleString()}).`);
    } else {
      reasons.push(`Healthy liquidity ($${Math.round(effectiveLp).toLocaleString()}).`);
    }
  } else {
    score -= 25;
    reasons.push('No active Solana pool liquidity reported.');
  }

  if (security.poolAgeMinutes !== null) {
    if (security.poolAgeMinutes < 60) {
      score -= 18;
      reasons.push(`Brand-new pool (${Math.max(1, Math.round(security.poolAgeMinutes))}m old).`);
    } else if (security.poolAgeMinutes < 1440) {
      score -= 8;
      reasons.push(`Young pool (${Math.round(security.poolAgeMinutes / 60)}h old).`);
    }
  }

  if (security.top10HolderPct !== null) {
    if (security.top10HolderPct > 50) {
      score -= 22;
      reasons.push(`High holder concentration: top 10 hold ${security.top10HolderPct.toFixed(1)}%.`);
    } else if (security.top10HolderPct > 30) {
      score -= 10;
      reasons.push(`Moderate holder concentration: top 10 hold ${security.top10HolderPct.toFixed(1)}%.`);
    } else {
      reasons.push(`Distributed holders: top 10 hold ${security.top10HolderPct.toFixed(1)}%.`);
    }
  }

  if (security.devHoldingPct !== null && security.devHoldingPct > 10) {
    score -= 16;
    reasons.push(`Developer wallet holds ${security.devHoldingPct.toFixed(1)}% of supply.`);
  }

  if (security.gtScore !== null) {
    if (security.gtScore < 40) {
      score -= 14;
      reasons.push(`Low CoinGecko GT Score (${Math.round(security.gtScore)}/100).`);
    } else if (security.gtScore >= 75) {
      reasons.push(`Strong CoinGecko GT Score (${Math.round(security.gtScore)}/100).`);
    }
  }

  if (security.topTradersSellRatio !== null && security.topTradersSellRatio >= 0.75) {
    score -= 10;
    reasons.push(
      `Heavy distribution: ${Math.round(security.topTradersSellRatio * 100)}% of top traders are net sellers.`
    );
  }

  if (bundle?.level === 'HIGH') {
    score -= 18;
    reasons.push(
      'High bundle / holder-cluster signal detected across recent blocks or equal-balance holders.'
    );
  } else if (bundle?.level === 'ELEVATED') {
    score -= 8;
    reasons.push(
      'Elevated same-block multi-wallet buy or holder-cluster signal detected.'
    );
  }

  if (assetClass === 'UNKNOWN') {
    reasons.push(
      'No CoinGecko classification for this mint — verdict reflects on-chain checks and market data only.'
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  let verdict: RiskAssessment['verdict'];
  if (clamped >= 70) {
    verdict = 'LOW_RISK';
  } else if (clamped >= 45) {
    verdict = 'MODERATE_RISK';
  } else {
    verdict = 'HIGH_RISK';
  }

  return {
    mode: 'LONG_TAIL_SAFETY',
    verdict,
    score: clamped,
    hapticWarning: verdict === 'HIGH_RISK' || bundle?.level === 'HIGH',
    reasons,
    disclaimer: TAPCHECK_MODEL_DISCLAIMER,
  };
}
