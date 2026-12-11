import { describe, expect, it } from 'vitest'
import { rewriteIncomingSystemPath } from './native-intent'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'

describe('rewriteIncomingSystemPath', () => {
  it('rewrites tapcheck://t/<mint> share links to root inspector query', () => {
    expect(rewriteIncomingSystemPath(`tapcheck://t/${BONK}`, 1700000000000)).toBe(`/?q=${BONK}&t=1700000000000`)
  })

  it('rewrites Android intentFilter URLs from GMGN, Pump.fun, DexScreener, Photon, and Solscan', () => {
    const urls = [
      `https://gmgn.ai/sol/token/${BONK}`,
      `https://pump.fun/coin/${BONK}`,
      `https://dexscreener.com/solana/${BONK}`,
      `https://photon-sol.tinyastro.io/en/lp/${BONK}`,
      `https://solscan.io/token/${BONK}`,
    ]
    for (const url of urls) {
      expect(rewriteIncomingSystemPath(url, 42)).toBe(`/?q=${BONK}&t=42`)
    }
  })

  it('preserves valid internal routes including /compare with mint params', () => {
    const comparePath = `/compare?a=${BONK}&b=${NVDAX}`
    expect(rewriteIncomingSystemPath(comparePath, 42)).toBe(comparePath)
    expect(rewriteIncomingSystemPath('/history', 42)).toBe('/history')
    expect(rewriteIncomingSystemPath('/about', 42)).toBe('/about')
    expect(rewriteIncomingSystemPath(`/?q=${BONK}&t=1`, 42)).toBe(`/?q=${BONK}&t=1`)
    expect(rewriteIncomingSystemPath('tapcheck://history', 42)).toBe('tapcheck://history')
  })

  it('routes share-intent dataUrl callbacks and unknown paths safely to root', () => {
    expect(rewriteIncomingSystemPath('tapcheck://dataUrl=tapcheckShareKey', 42)).toBe('/')
    expect(rewriteIncomingSystemPath('https://gmgn.ai/sol/token/', 42)).toBe('/')
    expect(rewriteIncomingSystemPath('', 42)).toBe('/')
  })

  it('rewrites Jupiter and Birdeye token pages to the inspector', () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
    expect(rewriteIncomingSystemPath(`https://jup.ag/tokens/${mint}`, 7)).toBe(`/?q=${mint}&t=7`)
    expect(rewriteIncomingSystemPath(`https://birdeye.so/token/${mint}?chain=solana`, 7)).toBe(`/?q=${mint}&t=7`)
  })
})
