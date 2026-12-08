import { describe, expect, it } from 'vitest'
import { mergeSnapshot, toChartSeries } from './pnl-history'

const reading = { totalValueUsd: 100, realisedPnlUsd: 5, unrealisedPnlUsd: -2 }

describe('mergeSnapshot', () => {
  it('keeps one point per hour, newest wins', () => {
    const t0 = new Date('2026-12-08T10:05:00Z')
    const t1 = new Date('2026-12-08T10:55:00Z')
    const first = mergeSnapshot([], reading, t0)
    const second = mergeSnapshot(first, { ...reading, totalValueUsd: 120 }, t1)
    expect(second).toHaveLength(1)
    expect(second[0].totalValueUsd).toBe(120)
  })

  it('appends across hours in chronological order', () => {
    const first = mergeSnapshot([], reading, new Date('2026-12-08T09:10:00Z'))
    const second = mergeSnapshot(first, { ...reading, totalValueUsd: 90 }, new Date('2026-12-08T11:10:00Z'))
    expect(second.map((p) => p.totalValueUsd)).toEqual([100, 90])
  })

  it('caps the series and rejects junk readings', () => {
    let series: ReturnType<typeof mergeSnapshot> = []
    for (let i = 0; i < 300; i += 1) {
      series = mergeSnapshot(series, reading, new Date(Date.UTC(2026, 0, 1, i)))
    }
    expect(series.length).toBe(240)
  })
})

describe('toChartSeries', () => {
  it('maps snapshots to chart points', () => {
    const series = toChartSeries([
      { at: '2026-12-08T10:00:00Z', totalValueUsd: 50, realisedPnlUsd: null, unrealisedPnlUsd: null },
      { at: '2026-12-08T11:00:00Z', totalValueUsd: 70, realisedPnlUsd: null, unrealisedPnlUsd: null },
    ])
    expect(series).toHaveLength(2)
    expect(series[1].price).toBe(70)
  })
})
