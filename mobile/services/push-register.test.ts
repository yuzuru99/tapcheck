import { afterEach, describe, expect, it, vi } from 'vitest'
import { syncRadarPush } from './push-register'
import type { RadarRule } from './tapcheck-api'

vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: { eas: { projectId: 'test-project' }, radarPush: { androidConfigured: true } } } },
}))
vi.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => ({ granted: true }),
  getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[testFixtureOnly]' }),
}))

const watcher: RadarRule = {
  id: 'audit',
  symbol: 'BONK',
  tokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  type: 'PRICE_ABOVE',
  threshold: 1,
}

afterEach(() => vi.unstubAllGlobals())

describe('Radar push enrollment', () => {
  it('requires a matching acknowledgement, not just HTTP 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ registered: false, rules: 0 })))
    await expect(syncRadarPush([watcher])).resolves.toEqual({ ok: false, reason: 'request_failed' })
  })

  it('reports an unconfigured server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    await expect(syncRadarPush([watcher])).resolves.toEqual({ ok: false, reason: 'server_unavailable' })
  })

  it('serializes enrollment and removal, keeping tokens out of URLs', async () => {
    const register = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body)
      return Response.json({ registered: body.rules.length > 0, rules: body.rules.length })
    })
    vi.stubGlobal('fetch', register)
    await expect(Promise.all([syncRadarPush([watcher]), syncRadarPush([])])).resolves.toEqual([
      { ok: true, registered: true },
      { ok: true, registered: false },
    ])
    expect(
      register.mock.calls.map(([url, init]) => [new URL(url).search, init.method, JSON.parse(init.body).rules.length]),
    ).toEqual([
      ['', 'POST', 1],
      ['', 'POST', 0],
    ])
  })
})
