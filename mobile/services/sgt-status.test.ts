import { beforeEach, describe, expect, it, vi } from 'vitest'
import { completeSgtStatus, resetSgtCache, type WalletResponse } from './tapcheck-api'
import { sgtBadgeLabel } from '@/features/tapcheck/wallet-tab'

vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => ({}) }))

const ADDRESS = '8yU2ZtqvHn7fGzZK3c4wBnqLgQ7rS9v5W2xY1aBcxF7G'

function wallet(seeker: Partial<WalletResponse['seeker']>): WalletResponse {
  return {
    address: ADDRESS,
    skrDomain: null,
    seeker: { hasGenesisToken: false, sgtMintAddress: null, skrBalance: 0, skrMint: '', ...seeker },
    portfolio: { totalValueUsd: 0, realisedPnlUsd: null, unrealisedPnlUsd: null, totalPnlPct: null },
    holdings: [],
    insights: [],
  } as unknown as WalletResponse
}

describe('completeSgtStatus', () => {
  beforeEach(() => resetSgtCache())

  it('trusts a settled backend answer and never asks the chain', async () => {
    const check = vi.fn()
    const verified = await completeSgtStatus(wallet({ hasGenesisToken: true, sgtStatus: 'verified' }), check)
    const none = await completeSgtStatus(wallet({ sgtStatus: 'none' }), check)
    expect(verified.seeker.sgtStatus).toBe('verified')
    expect(none.seeker.sgtStatus).toBe('none')
    expect(check).not.toHaveBeenCalled()
  })

  it('verifies on-device when the backend could not, and caches the answer', async () => {
    const check = vi.fn(async () => ({ status: 'verified' as const, sgtMintAddress: 'SgtMint' }))
    const first = await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check)
    expect(first.seeker).toMatchObject({ hasGenesisToken: true, sgtStatus: 'verified', sgtMintAddress: 'SgtMint' })
    // The Wallet tab and the Radar limit both ask: one chain lookup serves both.
    await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check)
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('treats an older backend without sgtStatus as unchecked', async () => {
    const check = vi.fn(async () => ({ status: 'none' as const, sgtMintAddress: null }))
    const result = await completeSgtStatus(wallet({}), check)
    expect(check).toHaveBeenCalledWith(ADDRESS)
    expect(result.seeker.sgtStatus).toBe('none')
  })

  it('keeps unknown uncached so the next refresh retries', async () => {
    const check = vi
      .fn()
      .mockResolvedValueOnce({ status: 'unknown', sgtMintAddress: null })
      .mockResolvedValueOnce({ status: 'verified', sgtMintAddress: 'SgtMint' })
    const first = await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check)
    expect(first.seeker).toMatchObject({ hasGenesisToken: false, sgtStatus: 'unknown' })
    const second = await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check)
    expect(second.seeker.hasGenesisToken).toBe(true)
  })

  it('cached answers expire', async () => {
    let now = 0
    const check = vi.fn(async () => ({ status: 'none' as const, sgtMintAddress: null }))
    await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check, () => now)
    now = 11 * 60_000
    await completeSgtStatus(wallet({ sgtStatus: 'unknown' }), check, () => now)
    expect(check).toHaveBeenCalledTimes(2)
  })
})

describe('sgtBadgeLabel', () => {
  it('never shows NO SGT for a lookup that failed', () => {
    expect(sgtBadgeLabel(wallet({ hasGenesisToken: true }).seeker)).toBe('SGT VERIFIED')
    expect(sgtBadgeLabel(wallet({ sgtStatus: 'none' }).seeker)).toBe('NO SGT')
    expect(sgtBadgeLabel(wallet({ sgtStatus: 'unknown' }).seeker)).toBe('SGT UNCHECKED')
  })
})
