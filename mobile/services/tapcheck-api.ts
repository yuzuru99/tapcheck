import { AppConfig } from '@/constants/app-config'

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

async function fetchProxyJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${AppConfig.apiBaseUrl}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string }
  if (!res.ok) {
    throw new Error(body.message ?? body.error ?? `Proxy HTTP ${res.status}`)
  }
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

export function fetchWalletSentinel(addressOrSkr: string): Promise<WalletResponse> {
  return fetchProxyJson<WalletResponse>(`/api/wallet/${encodeURIComponent(addressOrSkr)}`)
}

export function runRadarCheck(
  rules: RadarRule[],
): Promise<{ results: RadarCheckResult[]; attribution: string; checkedAt: string }> {
  return fetchProxyJson('/api/radar/check', {
    method: 'POST',
    body: JSON.stringify({ rules }),
  })
}
