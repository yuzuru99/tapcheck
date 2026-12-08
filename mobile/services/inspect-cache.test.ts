import { describe, expect, it } from 'vitest'
import { staleLabel } from './inspect-cache'

describe('staleLabel', () => {
  it('labels fresh, minutes, hours and days', () => {
    const now = Date.now()
    expect(staleLabel(new Date(now - 10_000).toISOString())).toBe('cached just now')
    expect(staleLabel(new Date(now - 12 * 60_000).toISOString())).toBe('cached 12m ago')
    expect(staleLabel(new Date(now - 5 * 3600_000).toISOString())).toBe('cached 5h ago')
    expect(staleLabel(new Date(now - 3 * 86400_000).toISOString())).toBe('cached 3d ago')
  })

  it('falls back when the timestamp is junk', () => {
    expect(staleLabel('not-a-date')).toBe('cached')
  })
})
