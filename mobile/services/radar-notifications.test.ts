import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(async () => null),
  AndroidImportance: { HIGH: 4 },
}))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() },
}))

const { readRadarAlert } = await import('./radar-notifications')

describe('readRadarAlert', () => {
  const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

  it('reads a server push as remote', () => {
    expect(readRadarAlert({ type: 'radar_alert', ruleId: 'r1', tokenAddress: mint, symbol: 'BONK' })).toEqual({
      ruleId: 'r1',
      tokenAddress: mint,
      symbol: 'BONK',
      remote: true,
    })
  })

  it('reads an in-app sweep alert as local', () => {
    expect(readRadarAlert({ type: 'radar_alert', source: 'local', ruleId: 'r1', tokenAddress: mint })?.remote).toBe(
      false,
    )
  })

  it('still opens alerts posted by older app versions, which carried no type', () => {
    expect(readRadarAlert({ ruleId: 'r1', tokenAddress: mint })?.tokenAddress).toBe(mint)
  })

  it('ignores notifications that are not radar alerts', () => {
    expect(readRadarAlert({ type: 'marketing', ruleId: 'r1', tokenAddress: mint })).toBeNull()
    expect(readRadarAlert({ ruleId: 'r1' })).toBeNull()
    expect(readRadarAlert(null)).toBeNull()
    expect(readRadarAlert('nope')).toBeNull()
  })
})
