/**
 * On-device Seeker Genesis Token check.
 *
 * The backend runs on Cloudflare, whose egress the public Solana RPC blocks,
 * and the keyless endpoints it can reach refuse getTokenAccountsByOwner. When
 * the backend therefore answers `sgtStatus: 'unknown'`, the phone asks the
 * public RPC itself — it is not blocked from a phone, needs no key, and costs
 * nobody anything. Read-only: two account reads, no signing.
 *
 * SGT rules (docs.solanamobile.com): a Token-2022 NFT (amount 1, decimals 0)
 * whose mint is a group member of, or points its metadata at,
 * GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te.
 */

export const DEVICE_RPC_URL = 'https://api.mainnet-beta.solana.com'
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const RPC_TIMEOUT_MS = 10_000
/** Same cap as the backend: a wallet's first 15 Token-2022 NFTs. */
const MAX_NFT_MINTS = 15

export type SgtStatus = 'verified' | 'none' | 'unknown'

export interface SgtResult {
  status: SgtStatus
  sgtMintAddress: string | null
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

async function rpc<T>(fetchImpl: FetchLike, method: string, params: unknown[]): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS)
  try {
    const res = await fetchImpl(DEVICE_RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const json = (await res.json()) as { result?: T }
    return json.result ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

interface TokenAccountsResult {
  value?: Array<{
    account?: {
      data?: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string; decimals?: number } } } }
    }
  }>
}

interface MintAccountsResult {
  value?: Array<{
    data?: {
      parsed?: {
        info?: { extensions?: Array<{ extension?: string; state?: { group?: string; metadataAddress?: string } }> }
      }
    }
  } | null>
}

export async function checkSgtOnDevice(
  walletAddress: string,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<SgtResult> {
  const owned = await rpc<TokenAccountsResult>(fetchImpl, 'getTokenAccountsByOwner', [
    walletAddress,
    { programId: TOKEN_2022_PROGRAM_ID },
    { encoding: 'jsonParsed' },
  ])
  if (!owned) return { status: 'unknown', sgtMintAddress: null }

  const nftMints = (owned.value ?? [])
    .filter((item) => {
      const amt = item.account?.data?.parsed?.info?.tokenAmount
      return amt?.amount === '1' && amt?.decimals === 0
    })
    .map((item) => item.account?.data?.parsed?.info?.mint)
    .filter((m): m is string => typeof m === 'string')
    .slice(0, MAX_NFT_MINTS)
  if (nftMints.length === 0) return { status: 'none', sgtMintAddress: null }

  const mints = await rpc<MintAccountsResult>(fetchImpl, 'getMultipleAccounts', [nftMints, { encoding: 'jsonParsed' }])
  if (!mints) return { status: 'unknown', sgtMintAddress: null }

  const accounts = mints.value ?? []
  for (let i = 0; i < accounts.length; i++) {
    const extensions = accounts[i]?.data?.parsed?.info?.extensions ?? []
    const isSgt = extensions.some(
      (ext) => ext.state?.group === SGT_GROUP_ADDRESS || ext.state?.metadataAddress === SGT_GROUP_ADDRESS,
    )
    if (isSgt) return { status: 'verified', sgtMintAddress: nftMints[i] ?? null }
  }
  return { status: 'none', sgtMintAddress: null }
}
