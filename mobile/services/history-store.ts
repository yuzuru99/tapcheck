import AsyncStorage from '@react-native-async-storage/async-storage'
import type { RiskVerdict } from './tapcheck-api'

const HISTORY_KEY = 'tapcheck:recent_checked_v1'

export interface RecentCheckedToken {
  address: string
  symbol: string
  score: number
  verdict: RiskVerdict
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
  const next = [entry, ...existing.filter((x) => x.address !== entry.address)].slice(0, 6)
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
  return next
}
