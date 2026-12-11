import { describe, expect, it } from 'vitest'
import { hasHoldingPrice, walletHoldingIdentity, walletHoldingsView } from './wallet-holdings'

const priced = { priceUsd: 0.001, valueUsd: 2 }
const valuationOnly = { priceUsd: null, valueUsd: 1 }
const unpriced = { priceUsd: null, valueUsd: 0 }
const invalid = { priceUsd: Number.NaN, valueUsd: Number.POSITIVE_INFINITY }

describe('Wallet holdings display', () => {
  it('hides unpriced and invalid prices without hiding known position values', () => {
    expect(walletHoldingsView([priced, unpriced, valuationOnly, invalid], true)).toEqual({
      holdings: [priced, valuationOnly],
      unpricedCount: 2,
    })
  })

  it('can reveal hidden holdings without changing their source values', () => {
    const input = [priced, unpriced]
    expect(walletHoldingsView(input, false)).toEqual({ holdings: input, unpricedCount: 1 })
    expect(hasHoldingPrice({ priceUsd: 0, valueUsd: 0 })).toBe(false)
  })

  it('shows a mint suffix for generic provider placeholders', () => {
    expect(walletHoldingIdentity({ address: '123456789abcdef', name: 'TOKEN', symbol: 'TOKEN' })).toEqual({
      symbol: 'Unknown token',
      meta: 'Mint 12345...cdef',
    })
  })
})
