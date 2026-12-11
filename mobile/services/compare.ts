import type { InspectResponse } from './tapcheck-api'

/**
 * Side-by-side comparison of two inspected tokens.
 *
 * All numbers come from the two inspect payloads; this module only decides which
 * side is better for a metric and how to render it, so it can be unit-tested
 * without a screen.
 */

export type Side = 'left' | 'right' | 'tie' | null

export interface CompareRow {
  label: string
  left: string
  right: string
  /** Which side wins; null when the metric is neutral or missing. */
  winner: Side
}

export interface CompareResult {
  leftSymbol: string
  rightSymbol: string
  leftVerdict: string
  rightVerdict: string
  leftScore: number
  rightScore: number
  rows: CompareRow[]
}

export function formatUsdShort(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A'
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`
  return `$${value.toFixed(value < 1 ? 6 : 2)}`
}

function pct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A'
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`
}

/** direction 'higher' means a bigger number is better. */
function compare(
  label: string,
  left: number | null | undefined,
  right: number | null | undefined,
  render: (value: number | null | undefined) => string,
  direction: 'higher' | 'lower' | 'none',
  tolerance = 0,
): CompareRow {
  const l = typeof left === 'number' && Number.isFinite(left) ? left : null
  const r = typeof right === 'number' && Number.isFinite(right) ? right : null
  let winner: Side = null
  if (direction !== 'none' && l !== null && r !== null && Math.abs(l - r) > tolerance) {
    winner = direction === 'higher' ? (l > r ? 'left' : 'right') : l < r ? 'left' : 'right'
  }
  return { label, left: render(l), right: render(r), winner }
}

/** True/false metric where `good` decides which boolean is the win. */
function compareBool(
  label: string,
  left: boolean | null | undefined,
  right: boolean | null | undefined,
  good: boolean,
): CompareRow {
  const render = (value: boolean | null | undefined) =>
    value === null || value === undefined ? 'Unknown' : value ? 'Yes' : 'No'
  let winner: Side = null
  if (typeof left === 'boolean' && typeof right === 'boolean' && left !== right) {
    winner = (left === good ? 'left' : 'right') as Side
  }
  return { label, left: render(left), right: render(right), winner }
}

export function buildComparison(left: InspectResponse, right: InspectResponse): CompareResult {
  const rows: CompareRow[] = [
    compare(
      'Safety score',
      left.assessment.score,
      right.assessment.score,
      (v) => (v == null ? 'N/A' : `${Math.round(v)}/100`),
      'higher',
    ),
    compare('Market cap', left.market?.marketCapUsd, right.market?.marketCapUsd, formatUsdShort, 'none'),
    compare('Deepest pool', left.security.liquidityUsd, right.security.liquidityUsd, formatUsdShort, 'higher'),
    compare('Volume 24h', left.security.volume24hUsd, right.security.volume24hUsd, formatUsdShort, 'higher'),
    compare(
      '1h change',
      left.market?.change1hPct,
      right.market?.change1hPct,
      (v) => (v == null ? 'N/A' : pct(v)),
      'higher',
    ),
    compare(
      '24h change',
      left.token.priceChange24hPct,
      right.token.priceChange24hPct,
      (v) => (v == null ? 'N/A' : pct(v)),
      'higher',
    ),
    compare(
      'From ATH',
      left.market?.athChangePct,
      right.market?.athChangePct,
      (v) => (v == null ? 'N/A' : pct(v, 1)),
      'higher',
    ),
    compare(
      'Holders',
      left.security.holderCount,
      right.security.holderCount,
      (v) => (v == null ? 'N/A' : Math.round(v).toLocaleString()),
      'higher',
    ),
    compare(
      'Top-10 holders',
      left.security.top10HolderPct,
      right.security.top10HolderPct,
      (v) => (v == null ? 'N/A' : `${v.toFixed(1)}%`),
      'lower',
    ),
    compare(
      'Transfer fee',
      left.security.transferFeeBps,
      right.security.transferFeeBps,
      (v) => (v == null ? 'None' : `${v / 100}%`),
      'lower',
    ),
    compareBool('Sell route to SOL', left.security.sellable, right.security.sellable, true),
    compareBool(
      'Mint authority revoked',
      left.security.mintAuthorityEnabled === null ? null : !left.security.mintAuthorityEnabled,
      right.security.mintAuthorityEnabled === null ? null : !right.security.mintAuthorityEnabled,
      true,
    ),
  ]

  return {
    leftSymbol: left.token.symbol,
    rightSymbol: right.token.symbol,
    leftVerdict: left.assessment.verdict,
    rightVerdict: right.assessment.verdict,
    leftScore: left.assessment.score,
    rightScore: right.assessment.score,
    rows,
  }
}
