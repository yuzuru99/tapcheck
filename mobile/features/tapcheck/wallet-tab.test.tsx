import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { WalletResponse } from '@/services/tapcheck-api'
import { describe, expect, it, vi } from 'vitest'
import { WalletTab } from './wallet-tab'

const wallet = vi.hoisted(() => ({ connect: vi.fn(), disconnect: vi.fn() }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet }))
const fetchWallet = vi.hoisted(() => vi.fn())
vi.mock('@/services/tapcheck-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/tapcheck-api')>()),
  fetchWalletSentinel: fetchWallet,
}))
vi.mock('@/services/pnl-history', () => ({ recordPnlSnapshot: async () => [], toChartSeries: () => [] }))
vi.mock('@/components/sparkline-chart', () => ({ SparklineChart: () => null }))
vi.mock('lucide-react-native', () => ({
  ChevronLeft: () => null,
  LogOut: () => null,
  PenLine: () => null,
  UserSearch: () => null,
  Wallet: () => null,
}))

async function renderWallet() {
  await render(
    <WalletTab inspectedWallet={null} refreshNonce={0} onClearInspectedWallet={vi.fn()} onSelectToken={vi.fn()} />,
  )
}

function walletResponse(domain: string): WalletResponse {
  return {
    address: domain,
    skrDomain: domain,
    attribution: 'test response',
    fetchedAt: '2026-01-01T00:00:00Z',
    seeker: { hasGenesisToken: false, sgtMintAddress: null, skrBalance: 0, skrMint: '' },
    portfolio: { totalValueUsd: 10, realisedPnlUsd: null, unrealisedPnlUsd: null, totalPnlPct: null },
    holdings: [],
    insights: [],
  }
}

it('keeps the newer wallet visible when an older lookup finishes late', async () => {
  let resolveOld!: (response: WalletResponse) => void
  const oldResponse = new Promise<WalletResponse>((resolve) => {
    resolveOld = resolve
  })
  fetchWallet.mockReset().mockReturnValueOnce(oldResponse).mockResolvedValueOnce(walletResponse('new.skr'))
  const props = { refreshNonce: 0, onClearInspectedWallet: vi.fn(), onSelectToken: vi.fn() }
  const view = await render(<WalletTab {...props} inspectedWallet="old.skr" />)
  await waitFor(() => expect(fetchWallet).toHaveBeenCalledWith('old.skr'))
  await view.rerender(<WalletTab {...props} inspectedWallet="new.skr" />)
  await screen.findByText('new.skr')
  await act(async () => {
    resolveOld(walletResponse('old.skr'))
    await oldResponse
  })
  expect(screen.getByText('new.skr')).toBeTruthy()
  expect(screen.queryByText('old.skr')).toBeNull()
})

describe('WalletTab authorization', () => {
  it('shows failure and lets the user retry the wallet request', async () => {
    wallet.connect.mockReset().mockRejectedValueOnce(new Error('User declined')).mockResolvedValueOnce(undefined)
    await renderWallet()
    await fireEvent.press(screen.getByTestId('wallet-connect'))
    await screen.findByText('Connection failed or was cancelled. User declined')
    await fireEvent.press(screen.getByTestId('wallet-connect'))
    await waitFor(() => expect(screen.queryByTestId('wallet-action-error')).toBeNull())
    expect(wallet.connect).toHaveBeenCalledTimes(2)
  })

  it('offers wallet authorization without exposing transaction signing', async () => {
    await renderWallet()
    expect(screen.getByTestId('wallet-connect')).toBeTruthy()
    expect(screen.queryByTestId('wallet-devnet-sign')).toBeNull()
  })
})

it('opens native SOL from the holdings list as wrapped SOL, which Check can inspect', async () => {
  const response = walletResponse('alice.skr')
  response.holdings = [
    {
      address: '11111111111111111111111111111111',
      symbol: 'SOL',
      name: 'Solana',
      imageUrl: null,
      balance: 0.1,
      valueUsd: 5.81,
      priceUsd: 58.1,
      priceChange24hPct: -4.8,
      realisedPnlUsd: null,
      unrealisedPnlUsd: null,
      riskTag: 'SAFE',
    },
  ]
  fetchWallet.mockReset().mockResolvedValue(response)
  const onSelectToken = vi.fn()
  await render(
    <WalletTab
      inspectedWallet="alice.skr"
      refreshNonce={0}
      onClearInspectedWallet={vi.fn()}
      onSelectToken={onSelectToken}
    />,
  )
  await fireEvent.press(await screen.findByLabelText('SOL'))
  expect(onSelectToken).toHaveBeenCalledWith('So11111111111111111111111111111111111111112')
})
