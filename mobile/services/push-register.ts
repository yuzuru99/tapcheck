import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { AppConfig } from '@/constants/app-config'
import type { RadarRule } from './tapcheck-api'

/**
 * Server-side radar delivery.
 *
 * Local checks only run while TapCheck is active. Closed-app alerts require
 * Android Firebase configuration, push registration, and a backend scheduler.
 * If registration fails, foreground checks still work.
 */

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  return extra?.eas?.projectId ?? null
}

function hasAndroidFcmConfig(): boolean {
  if (Platform.OS !== 'android') return true
  const extra = Constants.expoConfig?.extra as { radarPush?: { androidConfigured?: boolean } } | undefined
  return extra?.radarPush?.androidConfigured === true || Boolean(Constants.expoConfig?.android?.googleServicesFile)
}

export function isRadarPushConfigured(): boolean {
  return Platform.OS !== 'web' && hasAndroidFcmConfig() && Boolean(projectId())
}

export type PushSyncResult =
  | { ok: true; registered: boolean }
  | { ok: false; reason: 'no_project_id' | 'no_fcm_config' | 'no_permission' | 'server_unavailable' | 'request_failed' }

let registrationQueue: Promise<unknown> = Promise.resolve()

export function syncRadarPush(rules: RadarRule[]): Promise<PushSyncResult> {
  // Finish older writes before applying the newest watchlist to the server.
  const next = registrationQueue.then(() => registerRadarPush(rules))
  registrationQueue = next.catch(() => undefined)
  return next
}

async function registerRadarPush(rules: RadarRule[]): Promise<PushSyncResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'no_permission' }
  if (!hasAndroidFcmConfig()) return { ok: false, reason: 'no_fcm_config' }
  const id = projectId()
  if (!id) return { ok: false, reason: 'no_project_id' }

  try {
    const permissions = await Notifications.getPermissionsAsync()
    if (!permissions.granted) return { ok: false, reason: 'no_permission' }

    const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data
    const url = `${AppConfig.apiBaseUrl}/api/watch/register`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15_000)
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        token,
        rules: rules.map((rule) => ({
          id: rule.id,
          tokenAddress: rule.tokenAddress,
          symbol: rule.symbol,
          type: rule.type,
          threshold: rule.threshold,
          baselineLiquidityUsd: rule.baselineLiquidityUsd,
        })),
      }),
    }).finally(() => clearTimeout(timeout))
    if (!res.ok) return { ok: false, reason: res.status === 503 ? 'server_unavailable' : 'request_failed' }
    const acknowledgement = (await res.json()) as { registered?: boolean; rules?: number }
    const registered = rules.length > 0
    if (acknowledgement?.registered !== registered || acknowledgement.rules !== rules.length) {
      return { ok: false, reason: 'request_failed' }
    }
    return { ok: true, registered }
  } catch {
    return { ok: false, reason: 'request_failed' }
  }
}
