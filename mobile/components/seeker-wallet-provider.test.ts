import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * TapCheck is read-only on Mainnet. Seeker Connect / MWA authorizes a public address and nothing else,
 * so neither wallet provider may expose a way to sign or send. This guards against the template's
 * signing helpers creeping back in.
 */
const providers = ['./seeker-wallet-provider.tsx', './seeker-wallet-provider.web.tsx'].map((file) => ({
  file,
  source: readFileSync(new URL(file, import.meta.url), 'utf8'),
}))

describe('seeker wallet provider', () => {
  it.each(providers)('$file exposes no signing', ({ source }) => {
    expect(source).not.toMatch(/signAndSendTransactions|signTransactions|signMessages|signIn\b|sendTransactions/)
    expect(source).not.toMatch(/compileTransaction|getTransactionEncoder/)
  })

  it.each(providers)('$file still authorizes and clears an address', ({ source }) => {
    expect(source).toMatch(/async connect\(\)/)
    expect(source).toMatch(/async disconnect\(\)/)
  })
})
