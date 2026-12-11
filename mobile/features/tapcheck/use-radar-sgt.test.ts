import { act, renderHook, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchWalletSentinel } from '@/services/tapcheck-api'
import { useRadarSgt } from './use-radar-sgt'

vi.mock('@/services/tapcheck-api', () => ({ fetchWalletSentinel: vi.fn() }))
const fetchWallet = vi.mocked(fetchWalletSentinel)
type Wallet = Awaited<ReturnType<typeof fetchWalletSentinel>>

function wallet(address: string, hasGenesisToken = true): Wallet {
  return {
    address,
    skrDomain: null,
    attribution: 'test response',
    fetchedAt: '2026-01-01T00:00:00Z',
    seeker: { hasGenesisToken, sgtMintAddress: null, skrBalance: 0, skrMint: '' },
    portfolio: { totalValueUsd: 0, realisedPnlUsd: null, unrealisedPnlUsd: null, totalPnlPct: null },
    holdings: [],
    insights: [],
  }
}

function deferredWallet() {
  let resolve!: (value: Wallet) => void
  const promise = new Promise<Wallet>((fulfill) => {
    resolve = fulfill
  })
  return { promise, resolve }
}

beforeEach(() => fetchWallet.mockReset())

describe('Radar SGT entitlement', () => {
  it('verifies a restored account and clears its entitlement on switch or disconnect', async () => {
    const next = deferredWallet()
    fetchWallet.mockResolvedValueOnce(wallet('seeker')).mockReturnValueOnce(next.promise)
    const view = await renderHook(({ address }: { address?: string }) => useRadarSgt(address, 0), {
      initialProps: { address: 'seeker' },
    })
    await waitFor(() => expect(view.result.current).toBe(true))
    expect(fetchWallet).toHaveBeenCalledWith('seeker')

    await view.rerender({ address: 'other' })
    expect(view.result.current).toBe(false)
    await view.rerender({})
    await act(async () => {
      next.resolve(wallet('other'))
      await next.promise
    })
    expect(view.result.current).toBe(false)
    expect(fetchWallet).toHaveBeenCalledTimes(2)
  })

  it('ignores a stale SGT response after switching accounts', async () => {
    const old = deferredWallet()
    fetchWallet.mockReturnValueOnce(old.promise).mockResolvedValueOnce(wallet('new', false))
    const view = await renderHook(({ address }: { address: string }) => useRadarSgt(address, 0), {
      initialProps: { address: 'old' },
    })
    await view.rerender({ address: 'new' })
    await act(async () => {
      old.resolve(wallet('old'))
      await old.promise
    })
    expect(view.result.current).toBe(false)
  })

  it('ignores a pending response from before reconnecting the same wallet', async () => {
    const old = deferredWallet()
    fetchWallet.mockReturnValueOnce(old.promise).mockResolvedValueOnce(wallet('seeker', false))
    const view = await renderHook(({ address }: { address?: string }) => useRadarSgt(address, 0), {
      initialProps: { address: 'seeker' },
    })
    await view.rerender({})
    await view.rerender({ address: 'seeker' })
    await act(async () => {
      old.resolve(wallet('seeker'))
      await old.promise
    })
    expect(view.result.current).toBe(false)
  })

  it('uses Standard after a refresh fails or returns a different address', async () => {
    fetchWallet
      .mockResolvedValueOnce(wallet('seeker'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(wallet('different'))
    const view = await renderHook(({ nonce }: { nonce: number }) => useRadarSgt('seeker', nonce), {
      initialProps: { nonce: 0 },
    })
    await waitFor(() => expect(view.result.current).toBe(true))
    await view.rerender({ nonce: 1 })
    expect(view.result.current).toBe(false)
    await view.rerender({ nonce: 2 })
    expect(view.result.current).toBe(false)
    expect(fetchWallet).toHaveBeenCalledTimes(3)
  })
})
