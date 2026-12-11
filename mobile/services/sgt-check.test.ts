import { describe, expect, it, vi } from 'vitest'
import { DEVICE_RPC_URL, SGT_GROUP_ADDRESS, checkSgtOnDevice } from './sgt-check'

const WALLET = '8yU2ZtqvHn7fGzZK3c4wBnqLgQ7rS9v5W2xY1aBcxF7G'
const SGT_MINT = 'SgtMint1111111111111111111111111111111111111'

function rpcFetch(handlers: Record<string, unknown>) {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    const { method } = JSON.parse(String(init?.body)) as { method: string }
    const result = handlers[method]
    if (result === undefined) {
      return new Response(JSON.stringify({ error: { message: 'refused' } }), { status: 200 })
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { status: 200 })
  })
}

const nftAccount = (mint: string) => ({
  account: { data: { parsed: { info: { mint, tokenAmount: { amount: '1', decimals: 0 } } } } },
})

describe('checkSgtOnDevice', () => {
  it('verifies an SGT by its group membership, reading only the public RPC', async () => {
    const fetchImpl = rpcFetch({
      getTokenAccountsByOwner: {
        value: [nftAccount('OtherNft1111111111111111111111111111111111111'), nftAccount(SGT_MINT)],
      },
      getMultipleAccounts: {
        value: [
          {
            data: {
              parsed: { info: { extensions: [{ extension: 'tokenGroupMember', state: { group: 'Elsewhere' } }] } },
            },
          },
          {
            data: {
              parsed: {
                info: { extensions: [{ extension: 'tokenGroupMember', state: { group: SGT_GROUP_ADDRESS } }] },
              },
            },
          },
        ],
      },
    })
    await expect(checkSgtOnDevice(WALLET, fetchImpl)).resolves.toEqual({ status: 'verified', sgtMintAddress: SGT_MINT })
    expect(fetchImpl.mock.calls.every(([url]) => url === DEVICE_RPC_URL)).toBe(true)
    const methods = fetchImpl.mock.calls.map(
      ([, init]) => (JSON.parse(String(init?.body)) as { method: string }).method,
    )
    expect(methods).toEqual(['getTokenAccountsByOwner', 'getMultipleAccounts'])
  })

  it('reports none for a wallet without Token-2022 NFTs, without a second call', async () => {
    const fetchImpl = rpcFetch({ getTokenAccountsByOwner: { value: [] } })
    await expect(checkSgtOnDevice(WALLET, fetchImpl)).resolves.toEqual({ status: 'none', sgtMintAddress: null })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('stays unknown, never none, when the RPC refuses or the network fails', async () => {
    await expect(checkSgtOnDevice(WALLET, rpcFetch({}))).resolves.toEqual({ status: 'unknown', sgtMintAddress: null })
    const offline = vi.fn(async () => {
      throw new TypeError('Network request failed')
    })
    await expect(checkSgtOnDevice(WALLET, offline)).resolves.toEqual({ status: 'unknown', sgtMintAddress: null })
    const throttled = vi.fn(async () => new Response('Too many requests', { status: 429 }))
    await expect(checkSgtOnDevice(WALLET, throttled)).resolves.toEqual({ status: 'unknown', sgtMintAddress: null })
  })
})
