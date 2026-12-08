import AsyncStorage from '@react-native-async-storage/async-storage'
import type { InspectResponse } from './tapcheck-api'

/**
 * Last good inspect result per token, so re-opening a token without network
 * shows the previous card (clearly marked stale) instead of an error screen.
 */

const KEY = 'tapcheck:inspect_cache_v1'
const MAX_ENTRIES = 8
/** Full payloads include holders/traders; keep the cache small. */
const MAX_BYTES_PER_ENTRY = 180_000

export interface CachedInspect {
  address: string
  savedAt: string
  payload: InspectResponse
}

type CacheMap = Record<string, CachedInspect>

async function readAll(): Promise<CacheMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as CacheMap) : {}
  } catch {
    return {}
  }
}

export async function saveInspectResult(payload: InspectResponse): Promise<void> {
  const address = payload?.token?.address
  if (!address) return
  try {
    const entry: CachedInspect = { address, savedAt: new Date().toISOString(), payload }
    const serialised = JSON.stringify(entry)
    if (serialised.length > MAX_BYTES_PER_ENTRY) return
    const all = await readAll()
    all[address] = entry
    const trimmed = Object.values(all)
      .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))
      .slice(0, MAX_ENTRIES)
    const next: CacheMap = {}
    for (const item of trimmed) next[item.address] = item
    await AsyncStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // cache is best-effort
  }
}

export async function loadInspectResult(address: string): Promise<CachedInspect | null> {
  if (!address) return null
  const all = await readAll()
  return all[address] ?? null
}

export async function clearInspectCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

/** "12m ago" for the stale banner. */
export function staleLabel(savedAt: string): string {
  const saved = new Date(savedAt).getTime()
  if (!Number.isFinite(saved)) return 'cached'
  const mins = Math.floor((Date.now() - saved) / 60_000)
  if (mins < 1) return 'cached just now'
  if (mins < 60) return `cached ${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `cached ${hours}h ago`
  return `cached ${Math.floor(hours / 24)}d ago`
}
