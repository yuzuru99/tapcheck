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
  /** Notification id for alerts that came from the server, so a push is logged once. */
  id?: string
  ruleId: string
  symbol: string
  message: string
  currentValue: number | null
  firedAt: string
}

export interface RadarAlertTarget {
  ruleId: string
  tokenAddress: string
  symbol: string | null
  /** Sent by the server scan (push), not posted by the in-app sweep. */
  remote: boolean
}

/** Reads a radar alert out of notification data, from either the app or the server. */
export function readRadarAlert(data: unknown): RadarAlertTarget | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (typeof d.ruleId !== 'string' || typeof d.tokenAddress !== 'string') return null
  if (d.type !== undefined && d.type !== 'radar_alert') return null
  return {
    ruleId: d.ruleId,
    tokenAddress: d.tokenAddress,
    symbol: typeof d.symbol === 'string' ? d.symbol : null,
    remote: d.source !== 'local',
  }
}

/**
 * Foreground presentation: show the banner even while the app is open, except a
 * server push for a rule the in-app sweep already announced within the cooldown
 * (the app open means both paths see the same trigger).
 */
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const alert = readRadarAlert(notification.request.content.data)
      const show = alert?.remote ? await claimRemoteAlert(notification, alert) : true
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }
    },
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

/**
 * Records a server push in the alert log and cooldowns. Returns false when the
 * in-app sweep already alerted this rule inside the cooldown window.
 */
async function claimRemoteAlert(notification: Notifications.Notification, alert: RadarAlertTarget): Promise<boolean> {
  const id = notification.request.identifier
  const log = await loadAlertLog()
  if (log.some((entry) => entry.id === id)) return false
  const now = Date.now()
  const cooldowns = await loadCooldowns()
  if (now - (cooldowns[alert.ruleId] ?? 0) <= COOLDOWN_MS) return false
  await appendAlertLog([
    {
      id,
      ruleId: alert.ruleId,
      symbol: alert.symbol ?? notification.request.content.title ?? 'Radar',
      message: notification.request.content.body ?? '',
      currentValue: null,
      firedAt: new Date(notification.date || now).toISOString(),
    },
  ])
  cooldowns[alert.ruleId] = now
  await saveCooldowns(cooldowns)
  return true
}

/**
 * Pushes that arrived while TapCheck was closed are shown by Android directly.
 * Copy them into the alert log when the app opens, so the Radar log is complete.
 */
export async function syncDeliveredRadarAlerts(): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    const delivered = await Notifications.getPresentedNotificationsAsync()
    const log = await loadAlertLog()
    const known = new Set(log.map((entry) => entry.id).filter(Boolean))
    const entries: RadarAlertLogEntry[] = []
    for (const notification of delivered) {
      const alert = readRadarAlert(notification.request.content.data)
      const id = notification.request.identifier
      if (!alert?.remote || known.has(id)) continue
      entries.push({
        id,
        ruleId: alert.ruleId,
        symbol: alert.symbol ?? notification.request.content.title ?? 'Radar',
        message: notification.request.content.body ?? '',
        currentValue: null,
        firedAt: new Date(notification.date || Date.now()).toISOString(),
      })
    }
    if (entries.length === 0) return
    entries.sort((a, b) => b.firedAt.localeCompare(a.firedAt))
    await appendAlertLog(entries)
    // The user has already seen these; the in-app sweep should not repeat them.
    const cooldowns = await loadCooldowns()
    for (const entry of entries) {
      cooldowns[entry.ruleId] = Math.max(cooldowns[entry.ruleId] ?? 0, Date.parse(entry.firedAt))
    }
    await saveCooldowns(cooldowns)
  } catch {
    // The log is a convenience; a missed copy is not worth surfacing.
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
  // Never prompt from a sweep: asking is the user's call in the Radar tab.
  if (!(await hasRadarNotificationPermission())) return 0

  let shown = 0
  for (const result of fresh) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Radar · ${result.symbol}`,
          body: result.message,
          data: {
            type: 'radar_alert',
            source: 'local',
            ruleId: result.ruleId,
            tokenAddress: result.tokenAddress,
            symbol: result.symbol,
          },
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
