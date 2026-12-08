import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * Portfolio snapshots taken locally each time a wallet is loaded.
 *
 * CoinGecko serves current PnL but no timeseries, so the app builds its own
 * history on the device. One point per hour per wallet, capped, never uploaded.
 */

const KEY = 'tapcheck:pnl_history_v1'
const MAX_POINTS = 240 // ~10 days of hourly points
const ONE_HOUR_MS = 60 * 60 * 1000

export interface PnlSnapshot {
  /** ISO timestamp of the reading. */
  at: string
  totalValueUsd: number
  realisedPnlUsd: number | null
  unrealisedPnlUsd: number | null
}

type HistoryMap = Record<string, PnlSnapshot[]>

export interface PortfolioReading {
  totalValueUsd: number
  realisedPnlUsd: number | null
  unrealisedPnlUsd: number | null
}

/** Pure merge: newest snapshot wins inside the same hour bucket. */
export function mergeSnapshot(existing: PnlSnapshot[], reading: PortfolioReading, now: Date): PnlSnapshot[] {
  if (!Number.isFinite(reading.totalValueUsd)) return existing
  const snapshot: PnlSnapshot = {
    at: now.toISOString(),
    totalValueUsd: reading.totalValueUsd,
    realisedPnlUsd: reading.realisedPnlUsd,
    unrealisedPnlUsd: reading.unrealisedPnlUsd,
  }
  const bucket = Math.floor(now.getTime() / ONE_HOUR_MS)
  const kept = existing.filter((point) => Math.floor(new Date(point.at).getTime() / ONE_HOUR_MS) !== bucket)
  return [...kept, snapshot]
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .slice(-MAX_POINTS)
}

/** Chart series of portfolio value over time. */
export function toChartSeries(points: PnlSnapshot[]): Array<{ timestamp: number; price: number }> {
  return points
    .map((point) => ({ timestamp: Math.floor(new Date(point.at).getTime() / 1000), price: point.totalValueUsd }))
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.price))
}

async function readAll(): Promise<HistoryMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as HistoryMap) : {}
  } catch {
    return {}
  }
}

export async function recordPnlSnapshot(address: string, reading: PortfolioReading): Promise<PnlSnapshot[]> {
  if (!address) return []
  const all = await readAll()
  const next = mergeSnapshot(all[address] ?? [], reading, new Date())
  all[address] = next
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // history is best-effort
  }
  return next
}

export async function loadPnlHistory(address: string): Promise<PnlSnapshot[]> {
  if (!address) return []
  const all = await readAll()
  return all[address] ?? []
}

export async function clearPnlHistory(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
