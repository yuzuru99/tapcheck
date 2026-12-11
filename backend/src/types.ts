import type { AssetClass, Launchpad } from './assetClass.js';
import type { MarketSnapshot } from './marketData.js';

export type InspectMode = 'RWA_FAIR_PRICE' | 'LONG_TAIL_SAFETY';
export type RiskVerdict = 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK' | 'ISSUER_MANAGED';
export type SpreadStatus = 'DISCOUNT' | 'FAIR' | 'SLIGHT_PREMIUM' | 'HIGH_PREMIUM' | 'UNAVAILABLE';
export type BadgeTone = 'emerald' | 'purple' | 'amber' | 'red' | 'blue' | 'neutral';

export interface WalletTagBadge {
  code: string;
  label: string;
  tone: BadgeTone;
}

export interface ParsedInput {
  kind: 'SOLANA_ADDRESS' | 'SKR_DOMAIN' | 'SEARCH_QUERY' | 'UNKNOWN';
  value: string;
  sourceHint: 'raw' | 'dexscreener' | 'pumpfun' | 'birdeye' | 'solscan' | 'jupiter' | 'text' | 'skr' | 'search';
}

export interface TokenSecurityMetrics {
  mintAuthorityEnabled: boolean | null;
  freezeAuthorityEnabled: boolean | null;
  gtScore: number | null;
  poolAgeMinutes: number | null;
  liquidityUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  holderCount: number | null;
  top10HolderPct: number | null;
  devHoldingPct: number | null;
  topTradersSellRatio: number | null;
  topTradersCount: number | null;
  /** Which token program owns the mint (Token-2022 carries extra behaviour). */
  tokenProgram?: 'spl-token' | 'token-2022' | null;
  /** Fee charged on every transfer, in basis points (Token-2022 only). */
  transferFeeBps?: number | null;
  /** Issuer can force-move tokens out of any wallet. */
  permanentDelegate?: boolean;
  /** A custom program runs on every transfer. */
  transferHook?: boolean;
  /** New token accounts start frozen (holders cannot move them). */
  defaultFrozen?: boolean;
  nonTransferable?: boolean;
  closeMintAuthority?: boolean;
  /** Jupiter sell probe: can it be sold back to SOL at all? */
  sellable?: boolean | null;
  /** Price impact of the sell probe, in percent. */
  sellPriceImpactPct?: number | null;
}

export interface BundleSignalSummary {
  level: 'LOW' | 'ELEVATED' | 'HIGH';
  sameBlockBuySlots: number;
  coordinatedBuyerWallets: number;
  similarBalanceHolders: number;
  nonLpTop10Pct: number | null;
  devAddress: string | null;
  devHoldingPct: number | null;
  notes: string[];
}

export interface SmartWalletEntry {
  address: string;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  roiPct: number | null;
  totalBuyUsd: number;
  totalSellUsd: number;
  buyCount: number;
  sellCount: number;
  status: 'HOLDING' | 'PARTIAL' | 'EXITED';
  statusLabel: string;
  statusTone: BadgeTone;
  tag: 'SMART_PROFIT' | 'BOT_SCALPER' | 'WHALE' | 'SNIPER' | 'DUMPER';
  badges: WalletTagBadge[];
}

export interface TopHolderEntry {
  rank: number;
  address: string;
  label: string | null;
  percentage: number;
  valueUsd: number | null;
  isClustered: boolean;
  isPoolOrVault: boolean;
  badges: WalletTagBadge[];
}

export interface MemecoinIntel {
  bundle: BundleSignalSummary;
  smartWallets: SmartWalletEntry[];
  topHolders: TopHolderEntry[];
  tradePulse: {
    recentBuys: number;
    recentSells: number;
    buyRatioPct: number | null;
  };
}

export interface RwaSpreadMetrics {
  rwaId: string;
  assetName: string;
  issuer: string | null;
  solanaPoolPriceUsd: number | null;
  referencePriceUsd: number | null;
  spreadPct: number | null;
  status: SpreadStatus;
}

export interface RiskAssessment {
  mode: InspectMode;
  verdict: RiskVerdict;
  score: number;
  hapticWarning: boolean;
  reasons: string[];
  disclaimer: string;
  /** Asset class the model used (MEME, DEFI, STABLE, LST, WRAPPED, RWA, UNKNOWN). */
  assetClass?: AssetClass;
  /** Launchpad the mint came from, when CoinGecko or the mint suffix says so. */
  launchpad?: Launchpad | null;
  /** Primary CoinGecko category, used as the display tag (AI, GAMING, ...). */
  categoryLabel?: string | null;
}

export interface ChartPoint {
  timestamp: number;
  price: number;
}

export interface EndpointStatus {
  endpoint: string;
  ok: boolean;
  note?: string;
}

export interface InspectResponse {
  query: ParsedInput;
  resolvedAddress: string;
  skrDomain?: string | null;
  token: {
    address: string;
    name: string;
    symbol: string;
    imageUrl: string | null;
    priceUsd: number | null;
    priceChange24hPct: number | null;
    fdvUsd: number | null;
    primaryPoolAddress: string | null;
    primaryDex: string | null;
  };
  security: TokenSecurityMetrics;
  /** Aggregated market block (market cap, 1h move, ATH) when CoinGecko indexes it. */
  market?: MarketSnapshot;
  rwa: RwaSpreadMetrics | null;
  memecoinIntel: MemecoinIntel;
  assessment: RiskAssessment;
  chart24h: ChartPoint[];
  /** Hourly closes for the last 7 days. */
  chart7d: ChartPoint[];
  endpointsUsed: EndpointStatus[];
  attribution: string;
  fetchedAt: string;
}

export interface FeaturedDiscoveryItem {
  kind: 'RWA' | 'VETTED_POOL' | 'TRENDING_MEME';
  symbol: string;
  name: string;
  query: string;
  priceUsd: number | null;
  change24hPct: number | null;
  liquidityOrVolumeUsd: number | null;
  imageUrl: string | null;
}

export interface FeaturedCategories {
  trendingMemes: FeaturedDiscoveryItem[];
  tokenizedRwas: FeaturedDiscoveryItem[];
  vettedPools: FeaturedDiscoveryItem[];
}

export interface WalletHolding {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  balance: number;
  valueUsd: number;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  realisedPnlUsd: number | null;
  unrealisedPnlUsd: number | null;
  riskTag: 'SAFE' | 'WATCH' | 'RISK' | 'RWA' | 'MEME' | 'DEFI' | 'TRACKED';
}

export interface WalletInsightItem {
  id: string;
  title: string;
  summary: string;
  coinId: string | null;
  publishedAt: string | null;
}

export interface WalletResponse {
  address: string;
  skrDomain: string | null;
  seeker: {
    hasGenesisToken: boolean;
    /** 'unknown' when the RPC could not answer; the app then verifies on-device. */
    sgtStatus: 'verified' | 'none' | 'unknown';
    sgtMintAddress: string | null;
    skrBalance: number;
    skrMint: string;
  };
  portfolio: {
    totalValueUsd: number;
    realisedPnlUsd: number | null;
    unrealisedPnlUsd: number | null;
    totalPnlPct: number | null;
  };
  holdings: WalletHolding[];
  insights: WalletInsightItem[];
  endpointsUsed: EndpointStatus[];
  attribution: string;
  fetchedAt: string;
}

export interface RadarRule {
  id: string;
  tokenAddress: string;
  symbol: string;
  type: 'LP_DROP_PCT' | 'PRICE_BELOW' | 'PRICE_ABOVE' | 'RWA_SPREAD_BELOW';
  threshold: number;
  baselineLiquidityUsd?: number;
}

export interface RadarCheckResult {
  ruleId: string;
  tokenAddress: string;
  symbol: string;
  triggered: boolean;
  currentValue: number | null;
  message: string;
  checkedAt: string;
}
