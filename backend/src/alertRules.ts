/**
 * Radar rule evaluation, extracted from the request handler so alert thresholds
 * are unit-tested instead of only tried by hand in the app.
 */

export type RadarRuleType = 'LP_DROP_PCT' | 'PRICE_BELOW' | 'PRICE_ABOVE' | 'RWA_SPREAD_BELOW';

export interface RadarRuleLike {
  id: string;
  tokenAddress: string;
  symbol: string;
  type: RadarRuleType;
  threshold: number;
  baselineLiquidityUsd?: number;
}

export interface RadarSignal {
  price: number | null;
  liquidityUsd: number | null;
  /** Fair-price spread; only needed for RWA_SPREAD_BELOW rules. */
  spreadPct: number | null;
}

/**
 * `toFixed(4)` turns micro-cap prices into "$0.0000", and `toLocaleString` on
 * Workers renders "$186.705" (dot grouping). Both are formatted explicitly.
 */
function formatPrice(price: number): string {
  if (price >= 1) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

function formatUsdInt(value: number): string {
  return `$${Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

export interface RadarVerdict {
  triggered: boolean;
  currentValue: number | null;
  message: string;
}

export function evaluateRadarRule(rule: RadarRuleLike, signal: RadarSignal): RadarVerdict {
  const { price, liquidityUsd, spreadPct } = signal;

  if (rule.type === 'PRICE_BELOW') {
    const triggered = price !== null && price <= rule.threshold;
    return {
      triggered,
      currentValue: price,
      message:
        price === null
          ? `${rule.symbol}: price unavailable`
          : triggered
            ? `${rule.symbol} hit ${formatPrice(price)} (<= $${rule.threshold})`
            : `${rule.symbol} at ${formatPrice(price)} (target <= $${rule.threshold})`,
    };
  }

  if (rule.type === 'PRICE_ABOVE') {
    const triggered = price !== null && price >= rule.threshold;
    return {
      triggered,
      currentValue: price,
      message:
        price === null
          ? `${rule.symbol}: price unavailable`
          : triggered
            ? `${rule.symbol} broke above ${formatPrice(price)} (>= $${rule.threshold})`
            : `${rule.symbol} at ${formatPrice(price)} (target >= $${rule.threshold})`,
    };
  }

  if (rule.type === 'LP_DROP_PCT') {
    const baseLp = typeof rule.baselineLiquidityUsd === 'number' && Number.isFinite(rule.baselineLiquidityUsd)
      ? rule.baselineLiquidityUsd
      : null;
    if (liquidityUsd === null || baseLp === null || baseLp <= 0) {
      return {
        triggered: false,
        currentValue: liquidityUsd,
        message: `${rule.symbol}: waiting for baseline liquidity`,
      };
    }
    const dropPct = ((baseLp - liquidityUsd) / baseLp) * 100;
    const triggered = dropPct >= rule.threshold;
    return {
      triggered,
      currentValue: Math.round(dropPct * 100) / 100,
      message: triggered
        ? `ALERT: ${rule.symbol} liquidity dropped ${dropPct.toFixed(1)}% (now ${formatUsdInt(liquidityUsd)})`
        : `${rule.symbol} LP stable (${formatUsdInt(liquidityUsd)})`,
    };
  }

  const triggered = spreadPct !== null && spreadPct <= rule.threshold;
  return {
    triggered,
    currentValue: spreadPct,
    message:
      spreadPct === null
        ? `${rule.symbol}: reference spread unavailable`
        : triggered
          ? `${rule.symbol} spread is now ${spreadPct}% (<= ${rule.threshold}%)`
          : `${rule.symbol} spread at ${spreadPct}% (waiting for <= ${rule.threshold}%)`,
  };
}
