import { AppConfig } from '@/constants/app-config'
import { checkSgtOnDevice, type SgtResult, type SgtStatus } from '@/services/sgt-check'

export type InspectMode = 'RWA_FAIR_PRICE' | 'LONG_TAIL_SAFETY'
export type RiskVerdict = 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK' | 'ISSUER_MANAGED'
export type AssetClass = 'STABLE' | 'LST' | 'WRAPPED' | 'RWA' | 'DEFI' | 'MEME' | 'OTHER' | 'UNKNOWN'
export type SpreadStatus = 'DISCOUNT' | 'FAIR' | 'SLIGHT_PREMIUM' | 'HIGH_PREMIUM' | 'UNAVAILABLE'
export type BadgeTone = 'emerald' | 'purple' | 'amber' | 'red' | 'blue' | 'neutral'

export interface WalletTagBadge {
  code: string
  label: string
  tone: BadgeTone
}

export interface BundleSignalSummary {
  level: 'LOW' | 'ELEVATED' | 'HIGH'
  sameBlockBuySlots: number
  coordinatedBuyerWallets: number
  similarBalanceHolders: number
  nonLpTop10Pct: number | null
  devAddress: string | null
  devHoldingPct: number | null
  notes: string[]
}

export interface SmartWalletEntry {
  address: string
  realizedPnlUsd: number | null
  unrealizedPnlUsd: number | null
  roiPct?: number | null
  totalBuyUsd: number
  totalSellUsd: number
  buyCount: number
  sellCount: number
  status: 'HOLDING' | 'PARTIAL' | 'EXITED'
  statusLabel?: string
  statusTone?: BadgeTone
  tag: string
  badges?: WalletTagBadge[]
}

export interface TopHolderEntry {
  rank: number
  address: string
  label: string | null
  percentage: number
  valueUsd: number | null
  isClustered: boolean
  isPoolOrVault?: boolean
  badges?: WalletTagBadge[]
}

export interface MemecoinIntel {
  bundle: BundleSignalSummary
  smartWallets: SmartWalletEntry[]
  topHolders: TopHolderEntry[]
  tradePulse: {
    recentBuys: number
    recentSells: number
    buyRatioPct: number | null
  }
}

export interface InspectResponse {
  resolvedAddress: string
  skrDomain?: string | null
  token: {
    address: string
    name: string
    symbol: string
    imageUrl: string | null
    priceUsd: number | null
    priceChange24hPct: number | null
    fdvUsd: number | null
    primaryPoolAddress: string | null
    primaryDex: string | null
  }
  security: {
    mintAuthorityEnabled: boolean | null
    freezeAuthorityEnabled: boolean | null
    gtScore: number | null
    poolAgeMinutes: number | null
    liquidityUsd: number | null
    totalReserveUsd: number | null
    volume24hUsd: number | null
    holderCount: number | null
    top10HolderPct: number | null
    devHoldingPct: number | null
    topTradersSellRatio: number | null
    topTradersCount: number | null
    tokenProgram?: 'spl-token' | 'token-2022' | null
    transferFeeBps?: number | null
    permanentDelegate?: boolean
    transferHook?: boolean
    defaultFrozen?: boolean
    nonTransferable?: boolean
    closeMintAuthority?: boolean
    sellable?: boolean | null
    sellPriceImpactPct?: number | null
  }
  market?: {
    marketCapUsd: number | null
    volume24hUsd: number | null
    change1hPct: number | null
    change24hPct: number | null
    athUsd: number | null
    athChangePct: number | null
    athDate: string | null
    fdvUsd: number | null
  }
  rwa: {
    rwaId: string
    assetName: string
    issuer: string | null
    solanaPoolPriceUsd: number | null
    referencePriceUsd: number | null
    spreadPct: number | null
    status: SpreadStatus
  } | null
  memecoinIntel?: MemecoinIntel
  assessment: {
    mode: InspectMode
    verdict: RiskVerdict
    score: number
    hapticWarning: boolean
    reasons: string[]
    disclaimer: string
    assetClass?: AssetClass
    launchpad?: 'pump.fun' | 'letsbonk' | null
    categoryLabel?: string | null
  }
  chart24h: Array<{ timestamp: number; price: number }>
  chart7d?: Array<{ timestamp: number; price: number }>
  attribution: string
  fetchedAt: string
}

export interface FeaturedDiscoveryItem {
  kind: 'RWA' | 'VETTED_POOL' | 'TRENDING_MEME'
  symbol: string
  name: string
  query: string
  priceUsd: number | null
  change24hPct: number | null
  liquidityOrVolumeUsd: number | null
  imageUrl: string | null
}

export interface FeaturedCategories {
  trendingMemes: FeaturedDiscoveryItem[]
  tokenizedRwas: FeaturedDiscoveryItem[]
  vettedPools: FeaturedDiscoveryItem[]
}

export interface WalletHolding {
  address: string
  symbol: string
  name: string
  imageUrl: string | null
  balance: number
  valueUsd: number
  priceUsd: number | null
  priceChange24hPct: number | null
  realisedPnlUsd: number | null
  unrealisedPnlUsd: number | null
  riskTag: 'SAFE' | 'WATCH' | 'RISK' | 'RWA' | 'MEME' | 'DEFI' | 'TRACKED'
}

export interface WalletResponse {
  address: string
  skrDomain: string | null
  seeker: {
    hasGenesisToken: boolean
    /** 'unknown' when the backend's RPC could not answer; absent on older backends. */
    sgtStatus?: SgtStatus
    sgtMintAddress: string | null
    skrBalance: number
    skrMint: string
  }
  portfolio: {
    totalValueUsd: number
    realisedPnlUsd: number | null
    unrealisedPnlUsd: number | null
    totalPnlPct: number | null
  }
  holdings: WalletHolding[]
  insights: Array<{
    id: string
    title: string
    summary: string
    coinId: string | null
    publishedAt: string | null
  }>
  attribution: string
  fetchedAt: string
}

export interface RadarRule {
  id: string
  tokenAddress: string
  symbol: string
  type: 'LP_DROP_PCT' | 'PRICE_BELOW' | 'PRICE_ABOVE' | 'RWA_SPREAD_BELOW'
  threshold: number
  baselineLiquidityUsd?: number
}

export interface RadarCheckResult {
  ruleId: string
  tokenAddress: string
  symbol: string
  triggered: boolean
  currentValue: number | null
  message: string
  checkedAt: string
}

/** Native SOL as wallet APIs list it: the System Program id, which is not a token. */
export const NATIVE_SOL_ADDRESS = '11111111111111111111111111111111'
export const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112'

/** The address Check can inspect for a holding: native SOL becomes wrapped SOL. */
export function inspectableMint(address: string): string {
  return address === NATIVE_SOL_ADDRESS ? WRAPPED_SOL_MINT : address
}

const BASE58_CANDIDATE = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/
const SKR_CANDIDATE = /\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.skr)\b/i

export function extractClipboardSolanaCandidate(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  const skr = trimmed.match(SKR_CANDIDATE)
  if (skr?.[1]) return skr[1].toLowerCase()
  const addr = trimmed.match(BASE58_CANDIDATE)
  if (addr?.[1] && /[A-Z]/.test(addr[1]) && /[a-z0-9]/.test(addr[1])) {
    return addr[1]
  }
  return null
}

/** The proxy answered with an error: a real answer, not a connectivity problem. */
export class ProxyError extends Error {
  readonly status: number
  readonly code: string | null
  readonly body: Record<string, unknown>

  constructor(status: number, body: Record<string, unknown>) {
    const message = typeof body.message === 'string' ? body.message : null
    const code = typeof body.error === 'string' ? body.error : null
    super(message ?? code ?? `Proxy HTTP ${status}`)
    this.name = 'ProxyError'
    this.status = status
    this.code = code
    this.body = body
  }
}

/** Network failure, timeout or a 5xx: the cached copy is the honest fallback. */
export function isConnectivityError(err: unknown): boolean {
  return !(err instanceof ProxyError) || err.status >= 500
}

/** Wallet address the proxy redirected an inspect to, if any (`.skr` name or a pasted wallet). */
export function walletRedirect(err: unknown): string | null {
  if (!(err instanceof ProxyError) || err.code !== 'IS_WALLET') return null
  const skr = err.body.skrDomain
  const address = err.body.walletAddress
  if (typeof skr === 'string' && skr) return skr
  return typeof address === 'string' && address ? address : null
}

export const PROXY_TIMEOUT_MS = 30_000

async function fetchProxyJson<T>(path: string, init?: RequestInit): Promise<T> {
  // React Native's fetch never times out on its own; a dead connection would spin forever.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${AppConfig.apiBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
  } catch (err) {
    if (controller.signal.aborted)
      throw new Error('The TapCheck server took too long to answer. Check your connection.')
    throw err
  } finally {
    clearTimeout(timeout)
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new ProxyError(res.status, body)
  return body as T
}

export function inspectToken(query: string): Promise<InspectResponse> {
  return fetchProxyJson<InspectResponse>(`/api/inspect?q=${encodeURIComponent(query)}`)
}

export function fetchFeaturedDiscovery(): Promise<{
  categories?: FeaturedCategories
  hasMore?: { memes: boolean; rwa: boolean; vetted: boolean }
  items: FeaturedDiscoveryItem[]
  attribution: string
  fetchedAt: string
}> {
  return fetchProxyJson('/api/rwa/featured')
}

export function fetchDiscoverPage(
  category: 'memes' | 'rwa' | 'vetted',
  page: number,
): Promise<{
  category: 'memes' | 'rwa' | 'vetted'
  page: number
  items: FeaturedDiscoveryItem[]
  hasMore: boolean
  attribution: string
  fetchedAt: string
}> {
  return fetchProxyJson(
    `/api/discover?category=${encodeURIComponent(category)}&page=${encodeURIComponent(String(page))}`,
  )
}

const SGT_CACHE_MS = 10 * 60_000
const sgtCache = new Map<string, { result: SgtResult; at: number }>()

/** Test hook: forget on-device SGT answers. */
export function resetSgtCache(): void {
  sgtCache.clear()
}

/**
 * Fills in the SGT badge when the backend could not read it. The backend's RPC
 * cannot serve the lookup from Cloudflare, so the phone asks the public RPC
 * directly (read-only, keyless). Settled answers are cached per address so the
 * Wallet tab and the Radar limit share one lookup.
 */
export async function completeSgtStatus(
  wallet: WalletResponse,
  check: (address: string) => Promise<SgtResult> = checkSgtOnDevice,
  now: () => number = Date.now,
): Promise<WalletResponse> {
  const status = wallet.seeker.sgtStatus
  if (wallet.seeker.hasGenesisToken || status === 'none' || status === 'verified') {
    return { ...wallet, seeker: { ...wallet.seeker, sgtStatus: wallet.seeker.hasGenesisToken ? 'verified' : 'none' } }
  }

  const cached = sgtCache.get(wallet.address)
  let result = cached && now() - cached.at < SGT_CACHE_MS ? cached.result : null
  if (!result) {
    result = await check(wallet.address)
    if (result.status !== 'unknown') sgtCache.set(wallet.address, { result, at: now() })
  }
  return {
    ...wallet,
    seeker: {
      ...wallet.seeker,
      hasGenesisToken: result.status === 'verified',
      sgtStatus: result.status,
      sgtMintAddress: result.sgtMintAddress ?? wallet.seeker.sgtMintAddress,
    },
  }
}

export async function fetchWalletSentinel(addressOrSkr: string): Promise<WalletResponse> {
  const wallet = await fetchProxyJson<WalletResponse>(`/api/wallet/${encodeURIComponent(addressOrSkr)}`)
  return completeSgtStatus(wallet)
}

export function runRadarCheck(
  rules: RadarRule[],
): Promise<{ results: RadarCheckResult[]; attribution: string; checkedAt: string }> {
  return fetchProxyJson('/api/radar/check', {
    method: 'POST',
    body: JSON.stringify({ rules }),
  })
}
