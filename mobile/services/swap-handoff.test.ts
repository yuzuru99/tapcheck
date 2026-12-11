import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-intent-launcher', () => ({ startActivityAsync: vi.fn() }))
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }))
vi.mock('@react-native-clipboard/clipboard', () => ({ default: { setString: vi.fn() } }))

const { backpackSwapUrl, BACKPACK, canSwapToken, jupiterSwapUrl, openSwap, SEED_VAULT_WALLET, SOL_MINT } =
  await import('./swap-handoff')

const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

function deps(overrides: Partial<Parameters<typeof openSwap>[2]> = {}) {
  return {
    startActivityAsync: vi.fn(async () => ({ resultCode: 0 })),
    setClipboard: vi.fn(),
    openBrowser: vi.fn(async () => ({})),
    platform: 'android',
    ...overrides,
  }
}

describe('swap links', () => {
  it('uses the Backpack link format verified on a Seeker (from/to mints)', () => {
    expect(backpackSwapUrl(SKR)).toBe(`backpack://ul/v1/wallet/swap?from=${SOL_MINT}&to=${SKR}`)
  })

  it('builds a Jupiter pair with SOL as the input', () => {
    expect(jupiterSwapUrl(SKR)).toBe(`https://jup.ag/swap/SOL-${SKR}`)
  })

  it('only offers a swap for real SPL mints other than SOL', () => {
    expect(canSwapToken(SKR)).toBe(true)
    expect(canSwapToken(SOL_MINT)).toBe(false)
    expect(canSwapToken('11111111111111111111111111111111')).toBe(false)
    expect(canSwapToken('not a mint')).toBe(false)
    expect(canSwapToken(null)).toBe(false)
  })
})

describe('openSwap', () => {
  it('opens Backpack explicitly with a fresh task so the link is always read', async () => {
    const d = deps()
    expect(await openSwap('backpack', SKR, d)).toEqual({ ok: true, target: 'backpack', copiedMint: false })
    expect(d.startActivityAsync).toHaveBeenCalledWith('android.intent.action.VIEW', {
      data: backpackSwapUrl(SKR),
      flags: 0x10000000 | 0x00008000,
      ...BACKPACK,
    })
  })

  it('falls back to an implicit link if the Backpack activity moved, then reports not installed', async () => {
    const moved = deps({
      startActivityAsync: vi
        .fn()
        .mockRejectedValueOnce(new Error('ActivityNotFound'))
        .mockResolvedValueOnce({ resultCode: 0 }),
    })
    expect((await openSwap('backpack', SKR, moved)).ok).toBe(true)
    expect(moved.startActivityAsync).toHaveBeenLastCalledWith(
      'android.intent.action.VIEW',
      expect.not.objectContaining({ className: expect.anything() }),
    )

    const missing = deps({ startActivityAsync: vi.fn(async () => Promise.reject(new Error('ActivityNotFound'))) })
    expect(await openSwap('backpack', SKR, missing)).toEqual({
      ok: false,
      target: 'backpack',
      reason: 'not_installed',
      copiedMint: false,
    })
  })

  it('copies the mint before opening Seed Vault Wallet, which has no swap link', async () => {
    const d = deps()
    expect(await openSwap('seed-vault', SKR, d)).toEqual({ ok: true, target: 'seed-vault', copiedMint: true })
    expect(d.setClipboard).toHaveBeenCalledWith(SKR)
    expect(d.startActivityAsync).toHaveBeenCalledWith(
      'android.intent.action.MAIN',
      expect.objectContaining({ ...SEED_VAULT_WALLET, category: 'android.intent.category.LAUNCHER' }),
    )
  })

  it('treats a launch that never reports back as opened (new tasks return no result)', async () => {
    vi.useFakeTimers()
    const d = deps({ startActivityAsync: vi.fn(() => new Promise(() => undefined)) })
    const pending = openSwap('backpack', SKR, d)
    await vi.advanceTimersByTimeAsync(2_000)
    expect((await pending).ok).toBe(true)
    vi.useRealTimers()
  })

  it('uses the browser for Jupiter and refuses wallet hand-off off Android', async () => {
    const d = deps({ platform: 'web' })
    expect(await openSwap('jupiter', SKR, d)).toEqual({ ok: true, target: 'jupiter', copiedMint: false })
    expect(d.openBrowser).toHaveBeenCalledWith(jupiterSwapUrl(SKR))
    expect((await openSwap('backpack', SKR, d)).ok).toBe(false)
    expect(d.startActivityAsync).not.toHaveBeenCalled()
  })
})
