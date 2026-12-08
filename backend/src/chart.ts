import type { ChartPoint } from './types.js';

/**
 * CoinGecko onchain OHLCV rows are `[timestampSec, open, high, low, close, volume]`.
 * Parsed once, then split into the 24h and 7d series the app draws.
 */
export function parseOhlcvRows(rows: unknown): ChartPoint[] {
  if (!Array.isArray(rows)) return [];
  const points: ChartPoint[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const ts = Number(row[0]);
    const close = Number(row[4]);
    if (Number.isFinite(ts) && Number.isFinite(close)) {
      points.push({ timestamp: ts, price: close });
    }
  }
  return points.sort((a, b) => a.timestamp - b.timestamp);
}

/** Tail of the series: the last `hours` points. */
export function tailHours(points: ChartPoint[], hours: number): ChartPoint[] {
  if (hours <= 0) return [];
  return points.slice(-hours);
}
