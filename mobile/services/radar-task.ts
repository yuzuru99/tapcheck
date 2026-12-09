import { AppState, Platform } from 'react-native'
import { runRadarCheck } from '@/services/tapcheck-api'
import { notifyRadarTriggers } from '@/services/radar-notifications'
import { loadRadarRules } from '@/services/watchlist-store'

/**
 * Radar scheduling.
 *
 * This used to be an Android background task (expo-background-task/WorkManager).
 * That pulled androidx.work into the release build, whose startup initialiser
 * killed the process before the JS bundle loaded
 * (`NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init>`), so the
 * sweep now runs while the app is alive: every few minutes, and immediately when
 * the app comes back to the foreground.
 *
 * Out-of-app delivery is the backend's job: rules are mirrored with
 * syncRadarPush() and a scheduled job POSTs /api/watch/scan, which pushes via
 * Expo. See services/push-register.ts.
 */

export const RADAR_CHECK_INTERVAL_MS = 5 * 60 * 1000

let interval: ReturnType<typeof setInterval> | null = null
let subscription: { remove: () => void } | null = null
let running = false

async function tick(): Promise<void> {
  if (running) return
  if (Platform.OS !== 'web' && AppState.currentState !== 'active') return
  running = true
  try {
    const rules = await loadRadarRules()
    if (rules.length === 0) return
    const res = await runRadarCheck(rules)
    await notifyRadarTriggers(res.results)
  } catch {
    // A failed sweep is not worth surfacing: the next tick retries.
  } finally {
    running = false
  }
}

/** Starts the in-app sweep. Returns false where it cannot run (web). */
export async function registerRadarBackgroundTask(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  if (interval) return true
  interval = setInterval(() => {
    void tick()
  }, RADAR_CHECK_INTERVAL_MS)
  subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void tick()
  })
  return true
}

export async function unregisterRadarBackgroundTask(): Promise<void> {
  if (interval) {
    clearInterval(interval)
    interval = null
  }
  subscription?.remove()
  subscription = null
}
