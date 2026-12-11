import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'
import { SwapSheet } from './swap-sheet'

const openSwap = vi.hoisted(() => vi.fn())
vi.mock('@/services/swap-handoff', () => ({ openSwap }))
vi.mock('lucide-react-native', () => ({
  ArrowLeftRight: () => null,
  Globe: () => null,
  ShieldCheck: () => null,
  Wallet: () => null,
}))

const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

async function renderSheet() {
  const onClose = vi.fn()
  const onOpened = vi.fn()
  await render(<SwapSheet visible mint={SKR} symbol="SKR" onClose={onClose} onOpened={onOpened} />)
  return { onClose, onOpened }
}

describe('SwapSheet', () => {
  it('offers Backpack (pre-filled), Seed Vault Wallet and Jupiter, and says TapCheck never signs', async () => {
    await renderSheet()
    expect(screen.getByTestId('swap-option-backpack')).toBeTruthy()
    expect(screen.getByTestId('swap-option-seed-vault')).toBeTruthy()
    expect(screen.getByTestId('swap-option-jupiter')).toBeTruthy()
    expect(screen.getByText(/never signs/i)).toBeTruthy()
  })

  it('hands the mint to the chosen wallet and closes once it opened', async () => {
    openSwap.mockResolvedValueOnce({ ok: true, target: 'backpack', copiedMint: false })
    const { onClose, onOpened } = await renderSheet()
    await fireEvent.press(screen.getByTestId('swap-option-backpack'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(openSwap).toHaveBeenCalledWith('backpack', SKR)
    expect(onOpened).toHaveBeenCalledWith({ ok: true, target: 'backpack', copiedMint: false })
  })

  it('stays open and explains when the wallet is not installed', async () => {
    openSwap.mockResolvedValueOnce({ ok: false, target: 'backpack', reason: 'not_installed', copiedMint: false })
    const { onClose } = await renderSheet()
    await fireEvent.press(screen.getByTestId('swap-option-backpack'))
    await screen.findByText(/not installed/i)
    expect(onClose).not.toHaveBeenCalled()
  })
})
