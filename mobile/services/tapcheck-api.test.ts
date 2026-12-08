import { describe, expect, it } from 'vitest'
import { extractClipboardSolanaCandidate } from './tapcheck-api'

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
