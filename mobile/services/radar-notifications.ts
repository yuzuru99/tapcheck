import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import type { RadarCheckResult } from '@/services/tapcheck-api'

const COOLDOWN_KEY = 'tapcheck.radar.cooldown.v1'
const ALERT_LOG_KEY = 'tapcheck.radar.alertlog.v1'
const ALERT_LOG_LIMIT = 25
/** Don't re-alert the same rule more than once per window. */
const COOLDOWN_MS = 30 * 60 * 1000

export interface RadarAlertLogEntry {
  ruleId: string
  symbol: string
  message: string
  currentValue: number | null
  firedAt: string
}

/**
 * Foreground presentation: show the banner even while the app is open.
 * Registered at module scope so both the app and the background task see it.
 */
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
}

// Android 8+ needs a channel before anything can be posted to it. The id
// matches `defaultChannel` in app.json → expo-notifications plugin config.
if (Platform.OS === 'android') {
  void Notifications.setNotificationChannelAsync('radar-alerts', {
    name: 'Radar alerts',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#14F195',
  })
}

export async function hasRadarNotificationPermission(): Promise<boolean> {
  return Platform.OS !== 'web' && (await Notifications.getPermissionsAsync()).granted
}

export async function ensureRadarNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return true
  if (!current.canAskAgain) return false
  const asked = await Notifications.requestPermissionsAsync()
  return asked.granted
}

async function loadCooldowns(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(COOLDOWN_KEY)
    return raw ? (JSON.parse(raw) as Record<string, number>) : {}
  } catch {
    return {}
  }
}

async function saveCooldowns(map: Record<string, number>): Promise<void> {
  try {
    await AsyncStorage.setItem(COOLDOWN_KEY, JSON.stringify(map))
  } catch {
    // best effort — a lost cooldown only risks a duplicate alert
  }
}

export async function loadAlertLog(): Promise<RadarAlertLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(ALERT_LOG_KEY)
    return raw ? (JSON.parse(raw) as RadarAlertLogEntry[]) : []
  } catch {
    return []
  }
}

async function appendAlertLog(entries: RadarAlertLogEntry[]): Promise<void> {
  if (entries.length === 0) return
  try {
    const existing = await loadAlertLog()
    const next = [...entries, ...existing].slice(0, ALERT_LOG_LIMIT)
    await AsyncStorage.setItem(ALERT_LOG_KEY, JSON.stringify(next))
  } catch {
    // ignore — the log is a convenience, not a source of truth
  }
}

export async function clearAlertLog(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ALERT_LOG_KEY)
    await AsyncStorage.removeItem(COOLDOWN_KEY)
  } catch {
    // ignore
  }
}

/**
 * Fire one local notification per triggered rule (respecting the cooldown),
 * and append them to the on-device alert log so the Radar tab can show history.
 * Returns the number of notifications actually shown.
 */
export async function notifyRadarTriggers(results: RadarCheckResult[]): Promise<number> {
  const triggered = results.filter((r) => r.triggered)
  if (triggered.length === 0) return 0

  const now = Date.now()
  const cooldowns = await loadCooldowns()
  const fresh = triggered.filter((r) => {
    const last = cooldowns[r.ruleId] ?? 0
    return now - last > COOLDOWN_MS
  })

  const logEntries: RadarAlertLogEntry[] = fresh.map((r) => ({
    ruleId: r.ruleId,
    symbol: r.symbol,
    message: r.message,
    currentValue: r.currentValue,
    firedAt: r.checkedAt ?? new Date().toISOString(),
  }))
  await appendAlertLog(logEntries)
  if (logEntries.length > 0) {
    for (const entry of logEntries) cooldowns[entry.ruleId] = now
    await saveCooldowns(cooldowns)
  }

  if (Platform.OS === 'web') return 0
  if (!(await ensureRadarNotificationPermission())) return 0

  let shown = 0
  for (const result of fresh) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Radar · ${result.symbol}`,
          body: result.message,
          data: { ruleId: result.ruleId, tokenAddress: result.tokenAddress },
        },
        trigger: null,
      })
      shown += 1
    } catch {
      // one failed notification should not block the others
    }
  }
  return shown
}
