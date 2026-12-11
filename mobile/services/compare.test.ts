import { describe, expect, it } from 'vitest'
import { buildComparison, formatUsdShort } from './compare'
import type { InspectResponse } from './tapcheck-api'

function makeToken(over: Record<string, unknown>): InspectResponse {
  return {
    query: { kind: 'SEARCH_QUERY', value: 'x', sourceHint: 'search' },
    resolvedAddress: 'addr',
    token: {
      address: 'addr',
      name: 'Token',
      symbol: 'TKN',
      imageUrl: null,
      priceUsd: 1,
      priceChange24hPct: 0,
      fdvUsd: null,
      primaryPoolAddress: null,
      primaryDex: null,
    },
    security: {
      mintAuthorityEnabled: false,
      freezeAuthorityEnabled: false,
      gtScore: null,
      poolAgeMinutes: null,
      liquidityUsd: 10_000,
      totalReserveUsd: null,
      volume24hUsd: 1_000,
      holderCount: 100,
      top10HolderPct: 20,
      devHoldingPct: null,
      topTradersSellRatio: null,
      topTradersCount: null,
      sellable: true,
    },
    rwa: null,
    memecoinIntel: { bundle: { level: 'LOW' } } as never,
    assessment: {
      mode: 'LONG_TAIL_SAFETY',
      verdict: 'LOW_RISK',
      score: 70,
      hapticWarning: false,
      reasons: [],
      disclaimer: '',
    },
    chart24h: [],
    chart7d: [],
    endpointsUsed: [],
    attribution: '',
    fetchedAt: '2026-12-08T00:00:00Z',
    ...(over as object),
  } as InspectResponse
}

describe('buildComparison', () => {
  it('marks the better side per metric', () => {
    const left = makeToken({})
    const right = makeToken({
      security: { ...makeToken({}).security, liquidityUsd: 5_000, volume24hUsd: 2_000, sellable: false },
      market: {
        marketCapUsd: 1000,
        volume24hUsd: 2000,
        change1hPct: -3,
        change24hPct: -5,
        athUsd: 2,
        athChangePct: -80,
        athDate: null,
        fdvUsd: null,
      },
    })
    const cmp = buildComparison(left, right)
    const byLabel = new Map(cmp.rows.map((r) => [r.label, r]))
    expect(byLabel.get('Deepest pool')?.winner).toBe('left')
    expect(byLabel.get('Volume 24h')?.winner).toBe('right')
    expect(byLabel.get('Sell route to SOL')?.winner).toBe('left')
    // equal values are left unmarked rather than fake-tied
    expect(byLabel.get('Safety score')?.winner).toBe(null)
  })

  it('leaves neutral metrics unmarked', () => {
    const cmp = buildComparison(makeToken({}), makeToken({}))
    expect(cmp.rows.find((r) => r.label === 'Market cap')?.winner).toBe(null)
  })

  it('renders missing values as N/A and zero fees as None', () => {
    const cmp = buildComparison(makeToken({}), makeToken({}))
    const fee = cmp.rows.find((r) => r.label === 'Transfer fee')
    expect(fee?.left).toBe('None')
    expect(cmp.rows.find((r) => r.label === 'Market cap')?.left).toBe('N/A')
  })
})

describe('formatUsdShort', () => {
  it('formats ranges and rejects junk', () => {
    expect(formatUsdShort(2_730_000)).toBe('$2.73M')
    expect(formatUsdShort(26_870)).toBe('$26.9K')
    expect(formatUsdShort(null)).toBe('N/A')
    expect(formatUsdShort(Number.NaN)).toBe('N/A')
  })
})
