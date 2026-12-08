import { Platform } from 'react-native'
import { AppConfig } from '@/constants/app-config'

/**
 * Fire-and-forget error reporting to the backend, which logs one JSON line per
 * event. Deliberately tiny: no SDK, no user ids, capped per session so a broken
 * screen cannot spam the endpoint.
 */

const MAX_REPORTS_PER_SESSION = 10
let sent = 0

export function reportError(event: string, error: unknown): void {
  if (sent >= MAX_REPORTS_PER_SESSION) return
  sent += 1
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  try {
    void fetch(`${AppConfig.apiBaseUrl}/api/telemetry`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ event: event.slice(0, 80), message: message.slice(0, 500), platform: Platform.OS }),
    }).catch(() => {
      // reporting must never throw
    })
  } catch {
    // ignore
  }
}

/** Test hook. */
export function resetTelemetryBudget(): void {
  sent = 0
}
