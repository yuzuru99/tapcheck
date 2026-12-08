import AsyncStorage from '@react-native-async-storage/async-storage'
import type { InspectMode, RiskVerdict } from './tapcheck-api'

const HISTORY_KEY = 'tapcheck:recent_checked_v1'
/** Everything is local: no account, no sync, cleared from the History screen. */
const MAX_ENTRIES = 50

export interface RecentCheckedToken {
  address: string
  symbol: string
  name?: string
  score: number
  verdict: RiskVerdict
  mode?: InspectMode
  priceUsd?: number | null
  checkedAt: string
}

export async function loadRecentChecked(): Promise<RecentCheckedToken[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as RecentCheckedToken[]) : []
  } catch {
    return []
  }
}

export async function recordRecentChecked(
  entry: RecentCheckedToken,
): Promise<RecentCheckedToken[]> {
  const existing = await loadRecentChecked()
  const next = [entry, ...existing.filter((x) => x.address !== entry.address)].slice(0, MAX_ENTRIES)
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
  return next
}

export async function clearRecentChecked(): Promise<void> {
  try {
    await AsyncStorage.removeItem(HISTORY_KEY)
  } catch {
    // ignore
  }
}

/** "12m ago" style label without pulling in a date library. */
export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return ''
  const diffMin = Math.floor((Date.now() - then) / 60_000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const hours = Math.floor(diffMin / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(then).toLocaleDateString()
}
