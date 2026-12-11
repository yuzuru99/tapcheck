import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  extractClipboardSolanaCandidate,
  inspectableMint,
  inspectToken,
  isConnectivityError,
  PROXY_TIMEOUT_MS,
  ProxyError,
  walletRedirect,
} from './tapcheck-api'

describe('extractClipboardSolanaCandidate', () => {
  it('extracts Solana mint from raw CA, DexScreener URL, and .skr domain', () => {
    const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    expect(extractClipboardSolanaCandidate(usdc)).toBe(usdc)
    expect(extractClipboardSolanaCandidate(`https://dexscreener.com/solana/${usdc}`)).toBe(usdc)
    expect(extractClipboardSolanaCandidate('send to Alice.SKR please')).toBe('alice.skr')
    expect(extractClipboardSolanaCandidate('hello world')).toBeNull()
  })
})

describe('deep links from a shared card', () => {
  const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

  it('extracts the mint from tapcheck://t/<mint>', () => {
    expect(extractClipboardSolanaCandidate(`tapcheck://t/${mint}`)).toBe(mint)
  })

  it('extracts the mint from a shared message that wraps the link', () => {
    const message = `BONK — TapCheck LOW RISK · 82/100\nOpen in TapCheck: tapcheck://t/${mint}`
    expect(extractClipboardSolanaCandidate(message)).toBe(mint)
  })
})

describe('proxy errors', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps the server code and message, and only treats outages as connectivity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify({ error: 'TOKEN_NOT_FOUND', message: 'No pool' }), { status: 404 }),
      ),
    )
    const err = await inspectToken('nope').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ProxyError)
    expect((err as ProxyError).code).toBe('TOKEN_NOT_FOUND')
    expect((err as Error).message).toBe('No pool')
    expect(isConnectivityError(err)).toBe(false)
    expect(isConnectivityError(new ProxyError(503, {}))).toBe(true)
    expect(isConnectivityError(new TypeError('Network request failed'))).toBe(true)
  })

  it('turns a wallet answer into a redirect, preferring the .skr name', () => {
    const address = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
    expect(walletRedirect(new ProxyError(422, { error: 'IS_WALLET', walletAddress: address, skrDomain: null }))).toBe(
      address,
    )
    expect(
      walletRedirect(new ProxyError(422, { error: 'IS_WALLET', walletAddress: address, skrDomain: 'alice.skr' })),
    ).toBe('alice.skr')
    expect(walletRedirect(new ProxyError(404, { error: 'TOKEN_NOT_FOUND' }))).toBeNull()
    expect(walletRedirect(new Error('offline'))).toBeNull()
  })

  it('gives up on a silent connection instead of spinning forever', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      ),
    )
    const pending = inspectToken('BONK').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(PROXY_TIMEOUT_MS + 1)
    const err = await pending
    expect((err as Error).message).toMatch(/took too long/)
    expect(isConnectivityError(err)).toBe(true)
  })
})

describe('inspectableMint', () => {
  it('turns native SOL from a wallet into the wrapped SOL mint Check can inspect', () => {
    expect(inspectableMint('11111111111111111111111111111111')).toBe('So11111111111111111111111111111111111111112')
    expect(inspectableMint('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toBe(
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    )
  })
})
