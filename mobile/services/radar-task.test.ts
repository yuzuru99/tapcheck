import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Regression guard: WorkManager (expo-background-task / expo-task-manager) must
 * never come back into this module. Its androidx.startup initialiser crashed the
 * release build on launch:
 *   java.lang.NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init>
 * and the process died before the JS bundle loaded.
 */
const source = readFileSync(new URL('./radar-task.ts', import.meta.url), 'utf8')

describe('radar task', () => {
  it('does not depend on native background execution', () => {
    // Match imports only: the doc comment above still explains the crash.
    expect(source).not.toMatch(/from 'expo-background-task'/)
    expect(source).not.toMatch(/from 'expo-task-manager'/)
    expect(source).not.toMatch(/require\(['"]expo-(background-task|task-manager)['"]\)/)
  })

  it('sweeps in-app on an interval and on foreground', () => {
    expect(source).toMatch(/export const RADAR_CHECK_INTERVAL_MS = \d+ \* 60 \* 1000/)
    expect(source).toMatch(/AppState\.addEventListener\('change'/)
    expect(source).toMatch(/setInterval/)
  })

  it('exposes a foreground sweep, not a background task', () => {
    expect(source).toMatch(/export async function startRadarSweep\(\): Promise<boolean>/)
    expect(source).toMatch(/export async function stopRadarSweep\(\): Promise<void>/)
  })
})
