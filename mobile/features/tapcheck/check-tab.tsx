import Clipboard from '@react-native-clipboard/clipboard'
import { getAddMemoInstruction } from '@solana-program/memo'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SparklineChart } from '@/components/sparkline-chart'
import { t, useLang, verdictText } from '@/services/i18n'
import { loadInspectResult, saveInspectResult, staleLabel } from '@/services/inspect-cache'
import { reportError } from '@/services/telemetry'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  RefreshCw,
  Search,
} from 'lucide-react-native'
import { Segmented } from '@/components/ui/segmented'
import { ScoreRing } from '@/components/ui/score-ring'
import { Skeleton, SkeletonRow } from '@/components/ui/skeleton'
import { StatTile } from '@/components/ui/stat-tile'
import { TokenRow } from '@/components/ui/token-row'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { theme } from '@/constants/theme'
import { useNetwork } from '@/features/network/use-network'
import {
  loadRecentChecked,
  recordRecentChecked,
  type RecentCheckedToken,
} from '@/services/history-store'
import {
  extractClipboardSolanaCandidate,
  fetchDiscoverPage,
  fetchFeaturedDiscovery,
  inspectToken,
  type BadgeTone,
  type FeaturedDiscoveryItem,
  type InspectResponse,
  type RadarRule,
  type SmartWalletEntry,
  type TopHolderEntry,
  type WalletTagBadge,
} from '@/services/tapcheck-api'

interface CheckTabProps {
  externalQuery: string | null
  homeNonce: number
  refreshNonce: number
  onConsumeExternalQuery: () => void
  onAddRadarRule: (rule: RadarRule) => Promise<void>
  onInspectWallet: (walletAddress: string) => void
}

type CategoryKey = 'memes' | 'rwa' | 'vetted'

const PRESETS: Array<{
  tag: string
  tone: BadgeTone
  label: string
  value: string
  hint: string
}> = [
  {
    tag: 'MEME',
    tone: 'amber',
    label: 'BONK',
    value: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    hint: 'long-tail · pump.fun',
  },
  {
    tag: 'RWA',
    tone: 'purple',
    label: 'NVDAx',
    value: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    hint: 'tokenised equity',
  },
  {
    tag: 'RWA',
    tone: 'purple',
    label: 'TSLAx',
    value: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    hint: 'tokenised equity',
  },
  {
    tag: 'SEEKER',
    tone: 'emerald',
    label: 'SKR',
    value: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
    hint: 'genesis token',
  },
]

function relativeTime(iso: string): string {
  const ms = Date.now() - Date.parse(iso)
  if (!Number.isFinite(ms) || ms < 0) return 'just now'
  const mins = Math.floor(ms / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function verdictLabel(verdict: RecentCheckedToken['verdict']): string {
  return verdictText(verdict)
}

function formatUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/A'
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`
  if (val >= 1) return `$${val.toFixed(2)}`
  return `$${val.toPrecision(4)}`
}

function formatAge(mins: number | null): string {
  if (mins === null) return 'Unknown'
  if (mins < 60) return `${Math.max(1, Math.round(mins))}m`
  if (mins < 1440) return `${Math.round(mins / 60)}h`
  return `${Math.round(mins / 1440)}d`
}

function toneColors(tone: BadgeTone): { fg: string; bg: string; border: string } {
  switch (tone) {
    case 'emerald':
      return { fg: theme.emerald, bg: theme.emeraldBg, border: theme.emerald }
    case 'purple':
      return { fg: theme.purpleText, bg: theme.purpleBg, border: theme.purple }
    case 'amber':
      return { fg: theme.amber, bg: theme.amberBg, border: theme.amber }
    case 'red':
      return { fg: theme.red, bg: theme.redBg, border: theme.red }
    case 'blue':
      return { fg: theme.blue, bg: theme.blueBg, border: theme.blue }
    default:
      return { fg: theme.textMuted, bg: theme.neutralBg, border: theme.border }
  }
}

/**
 * Badge for the asset class the model actually used. Previously every non-RWA
 * token was labelled "LONG-TAIL", so memecoins and DEX tokens looked identical.
 */
function assetClassTag(cls?: string, categoryLabel?: string | null): { label: string; tone: BadgeTone } {
  switch (cls) {
    case 'OTHER':
      // CoinGecko indexed it, just not into a risk class: show its own category.
      return { label: categoryLabel ?? 'OTHER', tone: 'blue' }
    case 'MEME':
      return { label: 'MEME', tone: 'amber' }
    case 'DEFI':
      return { label: 'DEFI', tone: 'blue' }
    case 'STABLE':
      return { label: 'STABLE', tone: 'emerald' }
    case 'LST':
      return { label: 'LST', tone: 'purple' }
    case 'WRAPPED':
      return { label: 'WRAPPED', tone: 'neutral' }
    case 'RWA':
      return { label: 'RWA', tone: 'purple' }
    default:
      return { label: categoryLabel ?? 'UNCLASSIFIED', tone: 'neutral' }
  }
}

function TagPill({ label, tone }: { label: string; tone: BadgeTone }) {
  const c = toneColors(tone)
  return (
    <View style={[styles.tagPill, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Text style={[styles.tagPillText, { color: c.fg }]}>{label}</Text>
    </View>
  )
}

function TokenAvatar({ symbol, tone }: { symbol: string; tone: BadgeTone }) {
  const c = toneColors(tone)
  const initials = symbol.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'TK'
  return (
    <View style={[styles.avatar, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Text style={[styles.avatarText, { color: c.fg }]}>{initials}</Text>
    </View>
  )
}

function fallbackSmartBadges(w: SmartWalletEntry): WalletTagBadge[] {
  if (w.badges && w.badges.length > 0) return w.badges
  if (w.tag === 'BOT_SCALPER') return [{ code: 'HFT_MEV_BOT', label: 'MEV / HFT BOT', tone: 'amber' }]
  if (w.tag === 'WHALE') return [{ code: 'WHALE', label: 'WHALE', tone: 'purple' }]
  if (w.tag === 'DUMPER') return [{ code: 'DUMPER', label: 'HEAVY SELLER', tone: 'red' }]
  return [{ code: 'SMART_TRADER', label: 'SMART MONEY', tone: 'emerald' }]
}

function fallbackHolderBadges(h: TopHolderEntry): WalletTagBadge[] {
  if (h.badges && h.badges.length > 0) return h.badges
  if (h.isPoolOrVault || h.label) {
    return [{ code: 'LP_POOL', label: h.label ? `${h.label.toUpperCase()} POOL` : 'LP / POOL', tone: 'blue' }]
  }
  const out: WalletTagBadge[] = []
  if (h.isClustered) out.push({ code: 'BUNDLE_CLUSTER', label: 'BUNDLE CLUSTER', tone: 'red' })
  if (h.percentage >= 2) out.push({ code: 'TOP_WHALE', label: 'WHALE', tone: 'purple' })
  if (out.length === 0) out.push({ code: 'HOLDER', label: 'HOLDER', tone: 'neutral' })
  return out
}

export function CheckTab({
  externalQuery,
  homeNonce,
  refreshNonce,
  onConsumeExternalQuery,
  onAddRadarRule,
  onInspectWallet,
}: CheckTabProps) {
  useLang() // re-render labels when the language changes
  const { account, connect, sendTransactions } = useSeekerWallet()
  const { selectedNetwork } = useNetwork()
  const isDevnet = selectedNetwork.id.includes('devnet')

  const [input, setInput] = useState('')
  const [clipboardCandidate, setClipboardCandidate] = useState<string | null>(null)
  const [recentChecked, setRecentChecked] = useState<RecentCheckedToken[]>([])
  const [catItems, setCatItems] = useState<Record<CategoryKey, FeaturedDiscoveryItem[]>>({
    memes: [],
    rwa: [],
    vetted: [],
  })
  const [catPage, setCatPage] = useState<Record<CategoryKey, number>>({
    memes: 1,
    rwa: 1,
    vetted: 1,
  })
  const [catHasMore, setCatHasMore] = useState<Record<CategoryKey, boolean>>({
    memes: true,
    rwa: true,
    vetted: true,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('memes')
  const [intelTab, setIntelTab] = useState<'bundle' | 'smart' | 'holders'>('bundle')
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<InspectResponse | null>(null)
  const [actionBanner, setActionBanner] = useState<string | null>(null)
  const [copiedCa, setCopiedCa] = useState(false)
  const [chartRange, setChartRange] = useState<'24h' | '7d'>('24h')
  const [txSignature, setTxSignature] = useState<string | null>(null)
  const [signing, setSigning] = useState(false)

  const checkClipboard = useCallback(async () => {
    try {
      const text = await Clipboard.getString()
      const candidate = extractClipboardSolanaCandidate(text)
      setClipboardCandidate(candidate)
    } catch {
      setClipboardCandidate(null)
    }
  }, [])

  const loadFeatured = useCallback(async () => {
    try {
      const res = await fetchFeaturedDiscovery()
      if (res.categories) {
        setCatItems({
          memes: res.categories.trendingMemes,
          rwa: res.categories.tokenizedRwas,
          vetted: res.categories.vettedPools,
        })
      } else {
        setCatItems({
          memes: (res.items ?? []).filter((i) => i.kind === 'TRENDING_MEME'),
          rwa: (res.items ?? []).filter((i) => i.kind === 'RWA'),
          vetted: (res.items ?? []).filter((i) => i.kind === 'VETTED_POOL'),
        })
      }
      setCatPage({ memes: 1, rwa: 1, vetted: 1 })
      if (res.hasMore) {
        setCatHasMore(res.hasMore)
      }
    } catch {
      // keep existing items on transient failure
    }
  }, [])

  useEffect(() => {
    void checkClipboard()
    void loadFeatured()
    void loadRecentChecked().then(setRecentChecked)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkClipboard()
    })
    return () => sub.remove()
  }, [checkClipboard, loadFeatured])

  useEffect(() => {
    if (homeNonce > 0) {
      setResult(null)
      setError(null)
      setActionBanner(null)
      setTxSignature(null)
      setCopiedCa(false)
      setInput('')
    }
  }, [homeNonce])

  const handleLoadMore = async () => {
    if (loadingMore || !catHasMore[activeCategory]) return
    const nextPage = catPage[activeCategory] + 1
    setLoadingMore(true)
    try {
      const res = await fetchDiscoverPage(activeCategory, nextPage)
      setCatItems((prev) => {
        const existing = prev[activeCategory]
        const seen = new Set(existing.map((x) => x.query))
        const appended = res.items.filter((x) => !seen.has(x.query))
        return { ...prev, [activeCategory]: [...existing, ...appended] }
      })
      setCatPage((prev) => ({ ...prev, [activeCategory]: nextPage }))
      setCatHasMore((prev) => ({ ...prev, [activeCategory]: res.hasMore }))
    } catch {
      // ignore transient pagination error
    } finally {
      setLoadingMore(false)
    }
  }

  const runInspect = useCallback(async (queryText: string) => {
    const clean = queryText.trim()
    if (!clean) return
    setInput(clean)
    setLoading(true)
    setError(null)
    setActionBanner(null)
    setTxSignature(null)
    setCopiedCa(false)
    try {
      const data = await inspectToken(clean)
      setResult(data)
      void saveInspectResult(data)
      const nextHistory = await recordRecentChecked({
        address: data.token.address,
        symbol: data.token.symbol,
        name: data.token.name,
        score: data.assessment.score,
        verdict: data.assessment.verdict,
        mode: data.assessment.mode,
        priceUsd: data.token.priceUsd,
        checkedAt: data.fetchedAt,
      })
      setRecentChecked(nextHistory)
      if (data.assessment.hapticWarning) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      }
    } catch (err) {
      // No network (or upstream down): fall back to the last saved card for
      // this token and say plainly that it is stale.
      const cached = await loadInspectResult(clean)
      if (cached) {
        setResult(cached.payload)
        setError(null)
        setActionBanner(`${staleLabel(cached.savedAt)} — offline, showing the last saved result`)
      } else {
        setError(err instanceof Error ? err.message : 'Failed to inspect token')
      }
      reportError('inspect_failed', err)
    } finally {
      setLoading(false)
    }
  }, [])

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await checkClipboard()
      if (result?.token.address) {
        await runInspect(result.token.address)
      } else {
        await loadFeatured()
      }
    } finally {
      setRefreshing(false)
    }
  }, [checkClipboard, loadFeatured, result?.token.address, runInspect])

  const lastRefreshNonceRef = useRef(0)

  useEffect(() => {
    if (refreshNonce > 0 && refreshNonce !== lastRefreshNonceRef.current) {
      lastRefreshNonceRef.current = refreshNonce
      void handleManualRefresh()
    }
  }, [handleManualRefresh, refreshNonce])

  useEffect(() => {
    if (externalQuery) {
      void runInspect(externalQuery)
      onConsumeExternalQuery()
    }
  }, [externalQuery, onConsumeExternalQuery, runInspect])

  const handleShareResult = async () => {
    if (!result) return
    const a = result.assessment
    const lines = [
      `${result.token.symbol} — TapCheck ${a.verdict.replace('_', ' ')} · ${a.score}/100`,
      result.token.name,
      `CA: ${result.token.address}`,
    ]
    if (result.security.transferFeeBps)
      lines.push(`Transfer fee: ${result.security.transferFeeBps / 100}%`)
    if (result.security.sellable === false) lines.push('SELL ROUTE: none found (honeypot risk)')
    const top = a.reasons.slice(0, 3)
    if (top.length > 0) lines.push('', ...top.map((r) => `• ${r}`))
    lines.push('', `Open in TapCheck: tapcheck://t/${result.token.address}`)
    lines.push('Checked with TapCheck · data by CoinGecko')
    await Share.share({ message: lines.join('\n') })
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }

  const handleCopyCa = () => {
    if (!result?.token.address) return
    Clipboard.setString(result.token.address)
    setCopiedCa(true)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    setTimeout(() => setCopiedCa(false), 1800)
  }

  const handleQuickAlert = async (mode: 'lp' | 'spread' | 'dip' | 'pump') => {
    if (!result) return
    const price = result.token.priceUsd
    let rule: RadarRule
    let msg: string

    if (mode === 'spread') {
      rule = {
        id: `${result.token.address}-spread`,
        tokenAddress: result.token.address,
        symbol: result.token.symbol,
        type: 'RWA_SPREAD_BELOW',
        threshold: 0.5,
      }
      msg = `Added Fair-Spread Alert (<= 0.5%) for ${result.token.symbol} in Radar.`
    } else if (mode === 'dip' && price !== null && price > 0) {
      const target = Number((price * 0.9).toPrecision(4))
      rule = {
        id: `${result.token.address}-dip`,
        tokenAddress: result.token.address,
        symbol: result.token.symbol,
        type: 'PRICE_BELOW',
        threshold: target,
      }
      msg = `Added Dip Alert (-10% <= $${target}) for ${result.token.symbol} in Radar.`
    } else if (mode === 'pump' && price !== null && price > 0) {
      const target = Number((price * 1.25).toPrecision(4))
      rule = {
        id: `${result.token.address}-pump`,
        tokenAddress: result.token.address,
        symbol: result.token.symbol,
        type: 'PRICE_ABOVE',
        threshold: target,
      }
      msg = `Added Pump Alert (+25% >= $${target}) for ${result.token.symbol} in Radar.`
    } else {
      rule = {
        id: `${result.token.address}-lp`,
        tokenAddress: result.token.address,
        symbol: result.token.symbol,
        type: 'LP_DROP_PCT',
        threshold: 20,
        baselineLiquidityUsd: result.security.liquidityUsd ?? undefined,
      }
      msg = `Added LP-Drain Alert (> 20% drop) for ${result.token.symbol} in Radar.`
    }

    await onAddRadarRule(rule)
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    setActionBanner(msg)
  }

  const handleSwapOrVerify = async () => {
    if (!result) return
    setActionBanner(null)
    setTxSignature(null)
    if (!isDevnet) {
      await WebBrowser.openBrowserAsync(
        `https://jup.ag/swap/SOL-${encodeURIComponent(result.token.address)}`,
      )
      return
    }

    setSigning(true)
    try {
      if (!account) {
        await connect()
      }
      const memoText = `TapCheck Verified: ${result.token.symbol} (${result.token.address.slice(0, 8)}) | Mode ${result.assessment.mode} | Score ${result.assessment.score}/100`
      const sig = await sendTransactions([getAddMemoInstruction({ memo: memoText })])
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setTxSignature(sig)
      setActionBanner(`Devnet Proof Signed! Tap to view Tx ${sig.slice(0, 12)}... on Solscan`)
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Wallet signing cancelled')
    } finally {
      setSigning(false)
    }
  }

  const verdictColor =
    result?.assessment.verdict === 'HIGH_RISK'
      ? theme.red
      : result?.assessment.verdict === 'MODERATE_RISK'
        ? theme.amber
        : result?.assessment.verdict === 'ISSUER_MANAGED'
          ? theme.purple
          : theme.emerald

  const verdictBg =
    result?.assessment.verdict === 'HIGH_RISK'
      ? theme.redBg
      : result?.assessment.verdict === 'MODERATE_RISK'
        ? theme.amberBg
        : result?.assessment.verdict === 'ISSUER_MANAGED'
          ? theme.purpleBg
          : theme.emeraldBg

  const verdictTone =
    result?.assessment.verdict === 'HIGH_RISK'
      ? ('red' as const)
      : result?.assessment.verdict === 'MODERATE_RISK'
        ? ('amber' as const)
        : result?.assessment.verdict === 'ISSUER_MANAGED'
          ? ('purple' as const)
          : ('emerald' as const)

  const spreadGaugePct =
    result?.rwa?.spreadPct !== null && result?.rwa?.spreadPct !== undefined
      ? Math.max(8, Math.min(92, Math.round(((result.rwa.spreadPct + 3) / 7) * 100)))
      : 50

  const activeCategoryItems = catItems[activeCategory]
  const buyPct = result?.memecoinIntel?.tradePulse.buyRatioPct ?? null

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handleManualRefresh()}
          tintColor={theme.emerald}
        />
      }
    >
      {!result ? (
        <View style={styles.hero}>
          <View style={styles.heroGlow} pointerEvents="none" />
          <Text style={styles.heroKicker}>PRE-TRADE SAFETY</Text>
          <Text style={styles.heroTitle}>{t('check.heroTitle')}</Text>
          <Text style={styles.heroSub}>{t('check.heroBody')}</Text>

          <View style={styles.searchBox}>
            <Search size={16} color={theme.textDisabled} strokeWidth={2.4} />
            <TextInput
              testID="check-input"
              placeholder={t('check.placeholder')}
              placeholderTextColor={theme.textMuted}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => void runInspect(input)}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
            <Pressable
              testID="check-submit"
              style={({ pressed }) => [styles.checkBtn, pressed && { opacity: 0.85 }]}
              onPress={() => void runInspect(input)}
              accessibilityRole="button"
              accessibilityLabel="Run safety check"
            >
              <Text style={styles.checkBtnText}>Check</Text>
              <ArrowRight size={14} color={theme.inkOnAccent} strokeWidth={2.8} />
            </Pressable>
          </View>

          {clipboardCandidate && clipboardCandidate !== input ? (
            <Pressable
              style={styles.clipboardCallout}
              accessibilityRole="button"
              accessibilityLabel="Inspect the address found on the clipboard"
              onPress={() => void runInspect(clipboardCandidate)}
            >
              <ClipboardPaste size={14} color={theme.emerald} strokeWidth={2.4} />
              <Text style={styles.clipboardText} numberOfLines={1}>
                Clipboard: {clipboardCandidate.slice(0, 16)}… — tap to inspect
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!result ? (
        <View style={styles.quickGrid}>
          {PRESETS.map((p) => (
            <Pressable
              key={p.value}
              style={({ pressed }) => [styles.quickCard, pressed && { opacity: 0.85 }]}
              onPress={() => void runInspect(p.value)}
              accessibilityRole="button"
              accessibilityLabel={`Quick check ${p.label}`}
            >
              <View style={styles.quickTop}>
                <TagPill label={p.tag} tone={p.tone} />
                <ChevronRight size={13} color={theme.textDisabled} strokeWidth={2.4} />
              </View>
              <Text style={styles.quickSymbol}>{p.label}</Text>
              <Text style={styles.quickHint} numberOfLines={1}>
                {p.hint}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {recentChecked.length > 0 && !result ? (
        <View style={styles.recentCard}>
          <View style={styles.recentHead}>
            <Text style={styles.recentTitle}>RECENT CHECKS</Text>
            <Text style={styles.recentCount}>{recentChecked.length}</Text>
          </View>
          {recentChecked.slice(0, 4).map((rc, index) => {
            const rcTone: BadgeTone =
              rc.verdict === 'HIGH_RISK'
                ? 'red'
                : rc.verdict === 'MODERATE_RISK'
                  ? 'amber'
                  : rc.verdict === 'ISSUER_MANAGED'
                    ? 'purple'
                    : 'emerald'
            const rcColors = toneColors(rcTone)
            return (
              <Pressable
                key={rc.address}
                style={({ pressed }) => [
                  styles.recentRow,
                  index > 0 && styles.recentRowBorder,
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => void runInspect(rc.address)}
                accessibilityRole="button"
                accessibilityLabel={`Re-check ${rc.symbol}, score ${rc.score}`}
              >
                <View
                  style={[
                    styles.scoreBox,
                    { backgroundColor: rcColors.bg, borderColor: rcColors.border },
                  ]}
                >
                  <Text style={[styles.scoreNum, { color: rcColors.fg }]}>{rc.score}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.recentSymbol} numberOfLines={1}>
                    {rc.symbol}
                  </Text>
                  <Text style={styles.recentSub} numberOfLines={1}>
                    {verdictLabel(rc.verdict)} · {relativeTime(rc.checkedAt)}
                  </Text>
                </View>
                <ChevronRight size={13} color={theme.textDisabled} strokeWidth={2.4} />
              </Pressable>
            )
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.card}>
          <Text style={styles.muted}>Fetching CoinGecko onchain, bundle &amp; RWA data…</Text>
          <View style={{ marginTop: 12 }}>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        </View>
      ) : null}

      {error ? (
        <View style={[styles.card, { borderColor: theme.red }]}>
          <Text style={[styles.cardTitle, { color: theme.red }]}>Inspect Notice</Text>
          <Text style={styles.bodyText}>{error}</Text>
        </View>
      ) : null}

      {result && !loading ? (
        <View style={styles.card}>
          <View style={styles.cardTopBar}>
            <Pressable
              style={styles.backChip}
              accessibilityRole="button"
              accessibilityLabel="Back to home categories"
              onPress={() => {
                setResult(null)
                setError(null)
                setInput('')
              }}
            >
              <ChevronLeft size={14} color={theme.textMuted} strokeWidth={2.6} />
              <Text style={styles.backText}>Categories</Text>
            </Pressable>
            <Pressable
              style={styles.backChip}
              accessibilityRole="button"
              accessibilityLabel="Refresh token"
              onPress={() => void handleManualRefresh()}
            >
              <Text style={styles.backText}>Refresh</Text>
              <RefreshCw size={12} color={theme.textMuted} strokeWidth={2.6} />
            </Pressable>
          </View>

          <View style={styles.tokenHeader}>
            <TokenAvatar
              symbol={result.token.symbol}
              tone={result.assessment.mode === 'RWA_FAIR_PRICE' ? 'purple' : 'amber'}
            />
            <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
              <View style={styles.badgeWrapRow}>
                <Text style={styles.tokenSymbol} numberOfLines={1}>
                  {result.token.symbol}
                </Text>
                {(() => {
                  const cls = assetClassTag(result.assessment.assetClass, result.assessment.categoryLabel)
                  return <TagPill label={cls.label} tone={cls.tone} />
                })()}
                {result.assessment.launchpad ? (
                  <TagPill label={result.assessment.launchpad.toUpperCase()} tone="neutral" />
                ) : null}
              </View>
              <Text style={styles.tokenSub} numberOfLines={1}>
                {result.token.name} · {formatAge(result.security.poolAgeMinutes)} ·{' '}
                {result.token.primaryDex ?? 'Solana DEX'}
                {result.security.holderCount !== null
                  ? ` · ${Math.round(result.security.holderCount).toLocaleString()} holders`
                  : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              <Text style={styles.priceText}>{formatUsd(result.token.priceUsd)}</Text>
              {result.token.priceChange24hPct !== null ? (
                <Text
                  style={[
                    styles.changeTag,
                    { color: result.token.priceChange24hPct >= 0 ? theme.emerald : theme.red },
                  ]}
                >
                  {result.token.priceChange24hPct >= 0 ? '▲' : '▼'}{' '}
                  {Math.abs(result.token.priceChange24hPct).toFixed(2)}%
                </Text>
              ) : null}
            </View>
          </View>

          {result.market ? (
            <View style={styles.marketStrip}>
              <View style={styles.marketCell}>
                <Text style={styles.marketLabel}>MARKET CAP</Text>
                <Text style={styles.marketValue}>{formatUsd(result.market.marketCapUsd)}</Text>
              </View>
              <View style={styles.marketCell}>
                <Text style={styles.marketLabel}>VOL 24H</Text>
                <Text style={styles.marketValue}>{formatUsd(result.market.volume24hUsd)}</Text>
              </View>
              <View style={styles.marketCell}>
                <Text style={styles.marketLabel}>1H</Text>
                <Text
                  style={[
                    styles.marketValue,
                    {
                      color:
                        (result.market.change1hPct ?? 0) >= 0 ? theme.emerald : theme.red,
                    },
                  ]}
                >
                  {result.market.change1hPct === null
                    ? 'N/A'
                    : `${result.market.change1hPct >= 0 ? '+' : ''}${result.market.change1hPct.toFixed(2)}%`}
                </Text>
              </View>
              <View style={styles.marketCell}>
                <Text style={styles.marketLabel}>FROM ATH</Text>
                <Text style={[styles.marketValue, { color: theme.red }]}>
                  {result.market.athChangePct === null
                    ? 'N/A'
                    : `${result.market.athChangePct.toFixed(1)}%`}
                </Text>
                {result.market.athUsd !== null ? (
                  <Text style={styles.marketSub}>ATH {formatUsd(result.market.athUsd)}</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.utilityRow}>
            <Pressable
              style={styles.utilityBtn}
              accessibilityRole="button"
              accessibilityLabel="Share this result"
              onPress={() => void handleShareResult()}
            >
              <Text style={styles.utilityBtnText}>Share ↗</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              accessibilityRole="button"
              accessibilityLabel="Copy contract address"
              onPress={handleCopyCa}
            >
              <Text style={styles.utilityBtnText}>
                {copiedCa
                  ? '✓ CA Copied!'
                  : `Copy CA: ${result.token.address.slice(0, 5)}...${result.token.address.slice(-4)}`}
              </Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              accessibilityRole="button"
              accessibilityLabel="Open on Solscan"
              onPress={() =>
                void WebBrowser.openBrowserAsync(
                  `https://solscan.io/token/${encodeURIComponent(result.token.address)}`,
                )
              }
            >
              <Text style={styles.utilityBtnText}>Solscan ↗</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              accessibilityRole="button"
              accessibilityLabel="Open on DexScreener"
              onPress={() =>
                void WebBrowser.openBrowserAsync(
                  `https://dexscreener.com/solana/${encodeURIComponent(result.token.primaryPoolAddress ?? result.token.address)}`,
                )
              }
            >
              <Text style={styles.utilityBtnText}>DexScreener ↗</Text>
            </Pressable>
          </View>

          <View testID="verdict-banner" style={[styles.verdictBanner, { backgroundColor: verdictBg, borderColor: verdictColor }]}>
            <ScoreRing value={result.assessment.score} tone={verdictTone} size={44} thickness={3.5} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.verdictLabel, { color: verdictColor }]}>
                {verdictText(result.assessment.verdict)}
              </Text>
              <Text style={styles.verdictSub}>
                {result.assessment.mode === 'RWA_FAIR_PRICE'
                  ? 'Issuer authority · fair-price model · TapCheck'
                  : `${assetClassTag(result.assessment.assetClass, result.assessment.categoryLabel).label} safety & bundle model · TapCheck`}
              </Text>
            </View>
          </View>

          {result.rwa ? (
            <View style={styles.rwaBox}>
              <View style={styles.rwaHeaderRow}>
                <Text style={styles.sectionHeading}>Fair-Price Spread Meter</Text>
                <TagPill
                  label={result.rwa.status.replace('_', ' ')}
                  tone={
                    result.rwa.status === 'HIGH_PREMIUM'
                      ? 'red'
                      : result.rwa.status === 'SLIGHT_PREMIUM'
                        ? 'amber'
                        : 'emerald'
                  }
                />
              </View>
              <View style={styles.gaugeTrack}>
                <View
                  style={[
                    styles.gaugeFill,
                    {
                      width: `${spreadGaugePct}%`,
                      backgroundColor:
                        result.rwa.status === 'HIGH_PREMIUM'
                          ? theme.red
                          : result.rwa.status === 'SLIGHT_PREMIUM'
                            ? theme.amber
                            : theme.emerald,
                    },
                  ]}
                />
              </View>
              <View style={styles.rwaRow}>
                <View>
                  <Text style={styles.muted}>Solana Pool</Text>
                  <Text style={styles.metricVal}>{formatUsd(result.rwa.solanaPoolPriceUsd)}</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.muted}>Spread</Text>
                  <Text
                    style={[
                      styles.metricVal,
                      {
                        color:
                          result.rwa.status === 'HIGH_PREMIUM'
                            ? theme.red
                            : result.rwa.status === 'SLIGHT_PREMIUM'
                              ? theme.amber
                              : theme.emerald,
                      },
                    ]}
                  >
                    {result.rwa.spreadPct !== null
                      ? `${result.rwa.spreadPct >= 0 ? '+' : ''}${result.rwa.spreadPct}%`
                      : 'N/A'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.muted}>Market Ref</Text>
                  <Text style={styles.metricVal}>{formatUsd(result.rwa.referencePriceUsd)}</Text>
                </View>
              </View>
            </View>
          ) : null}

          <View style={styles.metricsGrid}>
            <MetricCell
              label="Mint Auth"
              value={
                result.security.mintAuthorityEnabled === null
                  ? 'Unknown'
                  : result.security.mintAuthorityEnabled
                    ? 'ENABLED'
                    : 'DISABLED'
              }
              tone={
                result.assessment.mode === 'RWA_FAIR_PRICE'
                  ? 'neutral'
                  : result.security.mintAuthorityEnabled
                    ? 'bad'
                    : 'good'
              }
            />
            <MetricCell
              label="Freeze Auth"
              value={
                result.security.freezeAuthorityEnabled === null
                  ? 'Unknown'
                  : result.security.freezeAuthorityEnabled
                    ? 'ENABLED'
                    : 'DISABLED'
              }
              tone={
                result.assessment.mode === 'RWA_FAIR_PRICE'
                  ? 'neutral'
                  : result.security.freezeAuthorityEnabled
                    ? 'bad'
                    : 'good'
              }
            />
            <MetricCell
              label="Sell Test"
              value={
                result.security.sellable === null || result.security.sellable === undefined
                  ? 'Unknown'
                  : result.security.sellable
                    ? `OK${result.security.sellPriceImpactPct !== null && result.security.sellPriceImpactPct !== undefined ? ` · ${result.security.sellPriceImpactPct}%` : ''}`
                    : 'NO ROUTE'
              }
              tone={
                result.security.sellable === false
                  ? 'bad'
                  : result.security.sellable
                    ? 'good'
                    : 'neutral'
              }
            />
            <MetricCell
              label="Token Program"
              value={
                result.security.tokenProgram === 'token-2022'
                  ? 'Token-2022'
                  : result.security.tokenProgram === 'spl-token'
                    ? 'SPL'
                    : 'N/A'
              }
              tone="neutral"
            />
            <MetricCell
              label="Transfer Fee"
              value={
                result.security.transferFeeBps === null || result.security.transferFeeBps === undefined
                  ? 'None'
                  : `${result.security.transferFeeBps / 100}%`
              }
              tone={(result.security.transferFeeBps ?? 0) >= 100 ? 'bad' : 'good'}
            />
            <MetricCell
              label="Deepest Pool LP"
              value={formatUsd(result.security.liquidityUsd)}
              tone={(result.security.liquidityUsd ?? 0) < 25_000 ? 'warn' : 'good'}
            />
            <MetricCell
              label="Top-10 Holders"
              value={
                result.security.top10HolderPct !== null
                  ? `${result.security.top10HolderPct.toFixed(1)}%`
                  : 'N/A'
              }
              tone={(result.security.top10HolderPct ?? 0) > 50 ? 'bad' : 'neutral'}
            />
            <MetricCell
              label="GT Score"
              value={
                result.security.gtScore !== null
                  ? `${Math.round(result.security.gtScore)}/100`
                  : 'N/A'
              }
              tone={(result.security.gtScore ?? 100) < 40 ? 'bad' : 'good'}
            />
            <MetricCell
              label="Total Reserve"
              value={formatUsd(result.security.totalReserveUsd)}
              tone="neutral"
            />
          </View>

          {(() => {
            const s = result.security
            const flags: string[] = []
            if (s.nonTransferable) flags.push('Non-transferable mint — cannot be sold')
            if (s.defaultFrozen) flags.push('New accounts start frozen')
            if (s.permanentDelegate) flags.push('Permanent delegate — issuer can move/burn your tokens')
            if (s.transferHook) flags.push('Transfer hook program runs on every transfer')
            if ((s.transferFeeBps ?? 0) >= 100)
              flags.push(`Transfer fee ${(s.transferFeeBps ?? 0) / 100}% on every move`)
            if (s.sellable === false) flags.push('Jupiter finds no route to sell this token')
            if (flags.length === 0) return null
            return (
              <View style={styles.extWarning}>
                <Text style={styles.extWarningTitle}>Token-2022 risk flags</Text>
                {flags.map((f) => (
                  <Text key={f} style={styles.extWarningLine}>
                    • {f}
                  </Text>
                ))}
              </View>
            )
          })()}

          <View style={{ gap: 8 }}>
            <Segmented
              items={[
                { key: '24h' as const, label: '24H' },
                { key: '7d' as const, label: '7D' },
              ]}
              value={chartRange}
              onChange={setChartRange}
            />
            <SparklineChart
              points={
                chartRange === '7d' && result.chart7d && result.chart7d.length > 1
                  ? result.chart7d
                  : result.chart24h
              }
              positive={(result.token.priceChange24hPct ?? 0) >= 0}
              label={chartRange === '7d' ? '7D Price Trend' : '24H Price Trend'}
            />
          </View>

          {result.memecoinIntel ? (
            <View style={styles.intelBox}>
              <View style={styles.intelHeader}>
                <Text style={styles.sectionHeading}>GMGN-Style Smart & Holder Intel</Text>
                <TagPill
                  label={`BUNDLE: ${result.memecoinIntel.bundle.level}`}
                  tone={
                    result.memecoinIntel.bundle.level === 'HIGH'
                      ? 'red'
                      : result.memecoinIntel.bundle.level === 'ELEVATED'
                        ? 'amber'
                        : 'emerald'
                  }
                />
              </View>

              <Segmented
                items={[
                  { key: 'bundle' as const, label: 'Bundle' },
                  { key: 'smart' as const, label: `Smart ${result.memecoinIntel?.smartWallets.length ?? 0}` },
                  { key: 'holders' as const, label: `Holders ${result.memecoinIntel?.topHolders.length ?? 0}` },
                ]}
                value={intelTab}
                onChange={setIntelTab}
              />

              {intelTab === 'bundle' ? (
                <View style={{ gap: 8 }}>
                  {buyPct !== null ? (
                    <View style={{ gap: 4 }}>
                      <View style={styles.rwaHeaderRow}>
                        <Text style={{ color: theme.emerald, fontSize: 11, fontWeight: '700' }}>
                          Buys {buyPct}% ({result.memecoinIntel.tradePulse.recentBuys})
                        </Text>
                        <Text style={{ color: theme.red, fontSize: 11, fontWeight: '700' }}>
                          Sells {100 - buyPct}% ({result.memecoinIntel.tradePulse.recentSells})
                        </Text>
                      </View>
                      <View style={styles.pressureTrack}>
                        <View style={[styles.pressureBuy, { width: `${buyPct}%` }]} />
                        <View style={[styles.pressureSell, { width: `${100 - buyPct}%` }]} />
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.metricsGrid}>
                    <MetricCell
                      label="Same-Block Buys"
                      value={`${result.memecoinIntel.bundle.sameBlockBuySlots} slots (${result.memecoinIntel.bundle.coordinatedBuyerWallets}w)`}
                      tone={result.memecoinIntel.bundle.sameBlockBuySlots >= 2 ? 'bad' : 'good'}
                    />
                    <MetricCell
                      label="Clustered Holders"
                      value={`${result.memecoinIntel.bundle.similarBalanceHolders} wallets`}
                      tone={result.memecoinIntel.bundle.similarBalanceHolders >= 3 ? 'bad' : 'neutral'}
                    />
                    <MetricCell
                      label="Non-LP Top 10"
                      value={
                        result.memecoinIntel.bundle.nonLpTop10Pct !== null
                          ? `${result.memecoinIntel.bundle.nonLpTop10Pct}%`
                          : 'N/A'
                      }
                      tone={(result.memecoinIntel.bundle.nonLpTop10Pct ?? 0) > 45 ? 'bad' : 'neutral'}
                    />
                    <MetricCell
                      label="Dev Holding"
                      value={
                        result.memecoinIntel.bundle.devHoldingPct !== null
                          ? `${result.memecoinIntel.bundle.devHoldingPct.toFixed(1)}%`
                          : '0% / None'
                      }
                      tone={(result.memecoinIntel.bundle.devHoldingPct ?? 0) >= 5 ? 'bad' : 'good'}
                    />
                  </View>
                  {result.memecoinIntel.bundle.notes.map((n, i) => (
                    <Text key={i} style={styles.muted}>
                      • {n}
                    </Text>
                  ))}
                </View>
              ) : null}

              {intelTab === 'smart' ? (
                <View style={{ gap: 8 }}>
                  {result.memecoinIntel.smartWallets.length === 0 ? (
                    <Text style={styles.muted}>
                      Smart-trader PnL is available on Solana tokens launched after Sep 2023 (excluding stablecoins).
                    </Text>
                  ) : (
                    result.memecoinIntel.smartWallets.map((w) => {
                      const badges = fallbackSmartBadges(w)
                      const statusLabel =
                        w.statusLabel ??
                        (w.status === 'HOLDING'
                          ? 'DIAMOND HOLD'
                          : w.status === 'PARTIAL'
                            ? 'TAKING PROFIT'
                            : 'EXITED 100%')
                      const statusTone: BadgeTone =
                        w.statusTone ??
                        (w.status === 'HOLDING'
                          ? 'emerald'
                          : w.status === 'PARTIAL'
                            ? 'amber'
                            : 'neutral')
                      return (
                        <Pressable
                          key={w.address}
                          style={styles.walletCardRow}
                          disabled={w.address.length < 32}
                          accessibilityRole="button"
                          accessibilityLabel={`Inspect wallet ${w.address.slice(0, 6)}`}
                          onPress={() => {
                            if (w.address.length >= 32) onInspectWallet(w.address)
                          }}
                        >
                          <View style={styles.walletRowTop}>
                            <Text style={styles.walletAddr}>
                              {w.address.slice(0, 5)}...{w.address.slice(-4)}
                            </Text>
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: '800',
                                color: (w.realizedPnlUsd ?? 0) >= 0 ? theme.emerald : theme.red,
                              }}
                            >
                              {w.realizedPnlUsd !== null
                                ? `${w.realizedPnlUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(w.realizedPnlUsd))}`
                                : 'N/A'}
                              {w.roiPct !== null && w.roiPct !== undefined
                                ? ` (${w.roiPct >= 0 ? '+' : ''}${w.roiPct}%)`
                                : ''}
                            </Text>
                          </View>

                          <View style={styles.badgeWrapRow}>
                            {badges.map((b, bi) => (
                              <TagPill key={`${b.code}-${bi}`} label={b.label} tone={b.tone} />
                            ))}
                            <TagPill label={statusLabel} tone={statusTone} />
                          </View>

                          <View style={styles.walletRowBottom}>
                            <Text style={styles.muted}>
                              Bought {formatUsd(w.totalBuyUsd)} ({w.buyCount}B) • Sold{' '}
                              {formatUsd(w.totalSellUsd)} ({w.sellCount}S)
                            </Text>
                            <Text style={styles.inspectLink}>Inspect →</Text>
                          </View>
                        </Pressable>
                      )
                    })
                  )}
                </View>
              ) : null}

              {intelTab === 'holders' ? (
                <View style={{ gap: 8 }}>
                  {result.memecoinIntel.topHolders.length === 0 ? (
                    <Text style={styles.muted}>Top-holder breakdown unavailable for this token.</Text>
                  ) : (
                    result.memecoinIntel.topHolders.map((h) => {
                      const canInspect = !h.isPoolOrVault && h.address.length >= 32
                      const badges = fallbackHolderBadges(h)
                      return (
                        <Pressable
                          key={`${h.rank}-${h.address}`}
                          style={styles.walletCardRow}
                          disabled={!canInspect}
                          accessibilityRole="button"
                          accessibilityLabel={`Inspect holder wallet ${h.address.slice(0, 6)}`}
                          onPress={() => {
                            if (canInspect) onInspectWallet(h.address)
                          }}
                        >
                          <View style={styles.walletRowTop}>
                            <Text style={styles.walletAddr}>
                              #{h.rank} {h.address.slice(0, 5)}...{h.address.slice(-4)}
                            </Text>
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: '800',
                                color: h.isClustered ? theme.red : theme.text,
                              }}
                            >
                              {h.percentage.toFixed(2)}% ({formatUsd(h.valueUsd)})
                            </Text>
                          </View>

                          <View style={styles.walletRowBottom}>
                            <View style={styles.badgeWrapRow}>
                              {badges.map((b, bi) => (
                                <TagPill key={`${b.code}-${bi}`} label={b.label} tone={b.tone} />
                              ))}
                            </View>
                            {canInspect ? (
                              <Text style={styles.inspectLink}>Inspect →</Text>
                            ) : null}
                          </View>
                        </Pressable>
                      )
                    })
                  )}
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.reasonsBox}>
            {result.assessment.reasons.map((r, i) => (
              <Text key={i} style={styles.reasonLine}>
                • {r}
              </Text>
            ))}
          </View>

          <View style={{ gap: 6 }}>
            <Text style={styles.muted}>Quick 1-Tap Radar Alerts:</Text>
            <View style={styles.utilityRow}>
              <Pressable
                style={styles.utilityBtn}
                accessibilityRole="button"
                accessibilityLabel={result.rwa ? 'Alert when spread is 0.5% or less' : 'Alert when liquidity drops 20%'}
                onPress={() => void handleQuickAlert(result.rwa ? 'spread' : 'lp')}
              >
                <Text style={styles.utilityBtnText}>
                  {result.rwa ? '+ Spread <= 0.5%' : '+ LP Drop 20%'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.utilityBtn}
                accessibilityRole="button"
                accessibilityLabel="Alert when price drops 10%"
                onPress={() => void handleQuickAlert('dip')}
              >
                <Text style={styles.utilityBtnText}>+ Dip -10%</Text>
              </Pressable>
              <Pressable
                style={styles.utilityBtn}
                accessibilityRole="button"
                accessibilityLabel="Alert when price rises 25%"
                onPress={() => void handleQuickAlert('pump')}
              >
                <Text style={styles.utilityBtnText}>+ Pump +25%</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            style={styles.primaryBtn}
            disabled={signing}
            accessibilityRole="button"
            accessibilityLabel={result?.rwa ? 'Verify the fair-price check on-chain' : 'Sign the on-chain verify memo'}
            onPress={() => void handleSwapOrVerify()}
          >
            <Text style={styles.primaryBtnText}>
              {signing
                ? 'Signing...'
                : isDevnet
                  ? 'Sign Verified Devnet Proof (MWA)'
                  : 'Open Jupiter Swap ↗ (in-app browser)'}
            </Text>
          </Pressable>

          {actionBanner ? (
            <Pressable
              disabled={!txSignature}
              accessibilityRole="button"
              accessibilityLabel="Open the signed transaction on Solscan"
              onPress={() => {
                if (txSignature) {
                  void WebBrowser.openBrowserAsync(
                    `https://solscan.io/tx/${encodeURIComponent(txSignature)}?cluster=devnet`,
                  )
                }
              }}
            >
              <Text style={[styles.actionBanner, txSignature && styles.underline]}>
                {actionBanner}
              </Text>
            </Pressable>
          ) : null}

          <Text style={styles.disclaimer}>{result.assessment.disclaimer}</Text>
          <Text style={styles.attribution}>{result.attribution}</Text>
        </View>
      ) : null}

      {!result && !loading ? (
        <View style={styles.card}>
          <View style={styles.cardTopBar}>
            <Text style={styles.sectionHeading}>Explore by Category</Text>
            <Pressable
              onPress={() => void handleManualRefresh()}
              accessibilityRole="button"
              accessibilityLabel="Refresh the discovery feed"
            >
              <Text style={styles.backText}>{refreshing ? 'Refreshing...' : '↻ Refresh Feed'}</Text>
            </Pressable>
          </View>

          <View style={{ marginTop: 10 }}>
            <Segmented
              items={[
                { key: 'memes' as const, label: 'Memes' },
                { key: 'rwa' as const, label: 'Stocks & RWA' },
                { key: 'vetted' as const, label: 'Bluechips' },
              ]}
              value={activeCategory}
              onChange={setActiveCategory}
            />
          </View>

          <Text style={styles.categoryDesc}>
            {activeCategory === 'memes'
              ? 'Top trending Solana memecoins — tap any coin for bundle signals, smart wallets, and top holders.'
              : activeCategory === 'rwa'
                ? 'Verified Solana tokenized stocks & gold — tap to check Fair-Price Spread vs reference market.'
                : 'Vetted high-GT-score liquid Solana pools — tap to inspect liquidity depth and holder distribution.'}
          </Text>

          {activeCategoryItems.length === 0 ? (
            <View>
              <Text style={styles.muted}>Loading top 10 live category feed from CoinGecko…</Text>
              <View style={{ marginTop: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </View>
            </View>
          ) : (
            <>
              {activeCategoryItems.map((item, idx) => {
                const itemTone: BadgeTone =
                  item.kind === 'RWA'
                    ? 'purple'
                    : item.kind === 'TRENDING_MEME'
                      ? 'amber'
                      : 'emerald'
                const itemTagLabel =
                  item.kind === 'RWA'
                    ? 'RWA'
                    : item.kind === 'TRENDING_MEME'
                      ? 'MEME'
                      : 'VETTED'
                return (
                  <TokenRow
                    key={`${item.query}-${idx}`}
                    rank={idx + 1}
                    symbol={item.symbol}
                    meta={`${item.name}${item.liquidityOrVolumeUsd !== null ? ` · LP ${formatUsd(item.liquidityOrVolumeUsd)}` : ''}`}
                    price={formatUsd(item.priceUsd)}
                    changePct={item.change24hPct}
                    badge={itemTagLabel}
                    tone={itemTone}
                    onPress={() => void runInspect(item.query)}
                  />
                )
              })}

              {catHasMore[activeCategory] ? (
                <Pressable
                  style={styles.loadMoreBtn}
                  disabled={loadingMore}
                  accessibilityRole="button"
                  accessibilityLabel="Load more tokens"
                  onPress={() => void handleLoadMore()}
                >
                  {loadingMore ? (
                    <ActivityIndicator color={theme.emerald} size="small" />
                  ) : (
                    <Text style={styles.loadMoreText}>Load More (+10)</Text>
                  )}
                </Pressable>
              ) : (
                <Text style={[styles.muted, { textAlign: 'center', paddingTop: 4 }]}>
                  Showing all {activeCategoryItems.length} tokens in this category
                </Text>
              )}
            </>
          )}
          <Text style={styles.attribution}>Data powered by CoinGecko API</Text>
        </View>
      ) : null}
    </ScrollView>
  )
}

function MetricCell({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: 'good' | 'warn' | 'bad' | 'neutral'
}) {
  const mappedTone = tone === 'bad' ? 'red' : tone === 'warn' ? 'amber' : tone === 'good' ? 'emerald' : 'neutral'
  return <StatTile label={label} value={value} tone={mappedTone} />
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  hero: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
    overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute',
    top: -70,
    right: -50,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(61,220,151,0.10)',
  },
  heroKicker: {
    color: theme.emerald,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  heroTitle: {
    color: theme.text,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginTop: 5,
  },
  heroSub: { color: theme.textMuted, fontSize: 11.5, marginTop: 4, lineHeight: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.bgSoft,
    borderColor: theme.borderStrong,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 5,
    height: 48,
    marginTop: 14,
  },
  searchInput: {
    flex: 1,
    color: theme.text,
    fontSize: 13.5,
    paddingVertical: 0,
    backgroundColor: 'transparent',
  },
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.emerald,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 38,
  },
  checkBtnText: { color: theme.inkOnAccent, fontWeight: '800', fontSize: 13 },
  clipboardCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: theme.emeraldBg,
    borderWidth: 1,
    borderColor: theme.emeraldBorder,
  },
  searchRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: theme.text,
    fontSize: 14,
  },
  goBtn: {
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  goBtnText: { color: '#06100C', fontWeight: '700', fontSize: 14 },
  clipboardPill: {
    backgroundColor: theme.emeraldBg,
    borderColor: theme.emerald,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  clipboardText: { color: theme.emerald, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickCard: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 12,
    gap: 5,
  },
  quickTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickSymbol: { color: theme.text, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  quickHint: { color: theme.textDisabled, fontSize: 10, fontWeight: '600' },
  recentCard: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  recentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  recentTitle: { color: theme.textDisabled, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.2 },
  recentCount: { color: theme.textMuted, fontSize: 10.5, fontWeight: '800' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  recentRowBorder: { borderTopWidth: 1, borderTopColor: theme.borderSoft },
  scoreBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNum: { fontSize: 13, fontWeight: '900' },
  recentSymbol: { color: theme.text, fontSize: 13, fontWeight: '800' },
  recentSub: { color: theme.textMuted, fontSize: 10.5, marginTop: 1 },
  tagPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  tagPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 12, fontWeight: '900' },
  rankNum: { color: theme.textMuted, fontSize: 12, fontWeight: '800', width: 20, textAlign: 'center' },
  badgeWrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  cardTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 2,
  },
  backText: { color: theme.textMuted, fontSize: 11.5, fontWeight: '700' },
  backChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.bgSoft,
    borderWidth: 1,
    borderColor: theme.borderSoft,
  },
  centerBox: { padding: 32, alignItems: 'center', gap: 10 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  tokenHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  tokenName: { color: theme.text, fontSize: 16, fontWeight: '800' },
  tokenSymbol: { color: theme.text, fontSize: 17.5, fontWeight: '900', letterSpacing: -0.3, flexShrink: 1 },
  tokenSub: { color: theme.textDisabled, fontSize: 11, fontWeight: '600' },
  changeTag: { fontSize: 11.5, fontWeight: '800' },
  priceText: { color: theme.text, fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },
  marketStrip: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 8,
  },
  marketCell: { flex: 1, gap: 2 },
  marketLabel: { color: theme.textMuted, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.6 },
  marketValue: { color: theme.text, fontSize: 12, fontWeight: '800' },
  marketSub: { color: theme.textMuted, fontSize: 9, fontWeight: '600' },
  utilityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  utilityBtn: {
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  utilityBtnText: { color: theme.text, fontSize: 11, fontWeight: '700' },
  muted: { color: theme.textMuted, fontSize: 12 },
  bodyText: { color: theme.text, fontSize: 13 },
  verdictBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  verdictLabel: { fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  verdictSub: { color: theme.textMuted, fontSize: 11, marginTop: 3, lineHeight: 15 },
  rwaBox: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  rwaHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gaugeTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#253047',
    overflow: 'hidden',
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 999,
  },
  pressureTrack: {
    height: 7,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: theme.surface,
  },
  pressureBuy: { height: '100%', backgroundColor: theme.emerald },
  pressureSell: { height: '100%', backgroundColor: theme.red },
  sectionHeading: { color: theme.text, fontSize: 14, fontWeight: '800' },
  rwaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCell: {
    width: '48%',
    backgroundColor: theme.surfaceElevated,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 2,
  },
  metricLabel: { color: theme.textMuted, fontSize: 11 },
  metricVal: { color: theme.text, fontSize: 14, fontWeight: '700' },
  reasonsBox: { gap: 4 },
  reasonLine: { color: theme.text, fontSize: 12, lineHeight: 18 },
  primaryBtn: {
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#06100C', fontWeight: '800', fontSize: 14 },
  actionBanner: {
    color: theme.emerald,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  underline: { textDecorationLine: 'underline' },
  categoryTabsRow: { flexDirection: 'row', gap: 6 },
  categoryTabBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
  },
  categoryTabText: { color: theme.textMuted, fontSize: 11, fontWeight: '700' },
  categoryDesc: { color: theme.textMuted, fontSize: 11, lineHeight: 16 },
  featuredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  featuredSymbol: { color: theme.text, fontSize: 14, fontWeight: '800' },
  loadMoreBtn: {
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.emerald,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  loadMoreText: { color: theme.emerald, fontSize: 13, fontWeight: '800' },
  intelBox: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  intelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  intelTabs: { flexDirection: 'row', gap: 6 },
  intelTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
  },
  intelTabBtnActive: {
    borderColor: theme.emerald,
    backgroundColor: theme.emeraldBg,
  },
  intelTabText: { color: theme.textMuted, fontSize: 11, fontWeight: '700' },
  walletCardRow: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 10,
    gap: 6,
  },
  walletRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletRowBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  walletAddr: { color: theme.text, fontSize: 13, fontWeight: '800' },
  inspectLink: { color: theme.emerald, fontSize: 11, fontWeight: '800' },
  disclaimer: { color: theme.textMuted, fontSize: 10, textAlign: 'center' },
  attribution: { color: theme.textMuted, fontSize: 11, textAlign: 'center', fontWeight: '600' },
  extWarning: {
    backgroundColor: 'rgba(255, 86, 86, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 86, 86, 0.35)',
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  extWarningTitle: { color: theme.red, fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  extWarningLine: { color: theme.text, fontSize: 11.5, lineHeight: 16 },
})
