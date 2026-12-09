import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { AppConfig } from '@/constants/app-config'
import type { RadarRule } from './tapcheck-api'

/**
 * Server-side radar delivery.
 *
 * The local background task is throttled by Android (~15 min, killable). When a
 * rule is armed we also hand the Expo push token and the rules to the backend,
 * which a scheduled job scans and pushes from. Every step degrades quietly: no
 * project id, no permission or an offline device just means local-only alerts.
 */

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  return extra?.eas?.projectId ?? null
}

function hasAndroidFcmConfig(): boolean {
  if (Platform.OS !== 'android') return true
  return Boolean(Constants.expoConfig?.android?.googleServicesFile)
}

export interface PushSyncResult {
  ok: boolean
  reason?: 'no_project_id' | 'no_fcm_config' | 'no_permission' | 'request_failed'
  token?: string
}

export async function syncRadarPush(rules: RadarRule[]): Promise<PushSyncResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'no_permission' }
  if (!hasAndroidFcmConfig()) return { ok: false, reason: 'no_fcm_config' }
  const id = projectId()
  if (!id) return { ok: false, reason: 'no_project_id' }

  try {
    const permissions = await Notifications.getPermissionsAsync()
    if (!permissions.granted) return { ok: false, reason: 'no_permission' }

    const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data
    const url = `${AppConfig.apiBaseUrl}/api/watch/register`

    if (rules.length === 0) {
      await fetch(`${url}?token=${encodeURIComponent(token)}`, { method: 'DELETE' })
      return { ok: true, token }
    }

    const res = await fetch(url, {
      method: 'POST',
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
    })
    if (!res.ok) return { ok: false, reason: 'request_failed', token }
    return { ok: true, token }
  } catch {
    return { ok: false, reason: 'request_failed' }
  }
}
