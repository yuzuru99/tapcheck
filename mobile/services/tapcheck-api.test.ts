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
