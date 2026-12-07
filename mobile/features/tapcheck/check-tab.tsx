import Clipboard from '@react-native-clipboard/clipboard'
import { getAddMemoInstruction } from '@solana-program/memo'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SparklineChart } from '@/components/sparkline-chart'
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

const PRESETS: Array<{ tag: string; tone: BadgeTone; label: string; value: string }> = [
  { tag: 'MEME', tone: 'amber', label: 'BONK', value: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { tag: 'RWA', tone: 'purple', label: 'NVDAx', value: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
  { tag: 'RWA', tone: 'purple', label: 'TSLAx', value: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB' },
  { tag: 'SEEKER', tone: 'emerald', label: 'SKR', value: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' },
]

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
      const nextHistory = await recordRecentChecked({
        address: data.token.address,
        symbol: data.token.symbol,
        score: data.assessment.score,
        verdict: data.assessment.verdict,
        checkedAt: data.fetchedAt,
      })
      setRecentChecked(nextHistory)
      if (data.assessment.hapticWarning) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect token')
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

  useEffect(() => {
    if (refreshNonce > 0) {
      void handleManualRefresh()
    }
  }, [refreshNonce])

  useEffect(() => {
    if (externalQuery) {
      void runInspect(externalQuery)
      onConsumeExternalQuery()
    }
  }, [externalQuery, onConsumeExternalQuery, runInspect])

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
      <View style={styles.searchRow}>
        <TextInput
          placeholder="Ticker (NVDAx), CA, Pool URL, or .skr"
          placeholderTextColor={theme.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => void runInspect(input)}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Pressable style={styles.goBtn} onPress={() => void runInspect(input)}>
          <Text style={styles.goBtnText}>Check</Text>
        </Pressable>
      </View>

      {clipboardCandidate && clipboardCandidate !== input ? (
        <Pressable
          style={styles.clipboardPill}
          onPress={() => void runInspect(clipboardCandidate)}
        >
          <Text style={styles.clipboardText}>
            Clipboard detected: {clipboardCandidate.slice(0, 14)}... • Tap to Inspect
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.presetRow}>
        {PRESETS.map((p) => (
          <Pressable
            key={p.value}
            style={styles.presetChip}
            onPress={() => void runInspect(p.value)}
          >
            <TagPill label={p.tag} tone={p.tone} />
            <Text style={styles.presetText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      {recentChecked.length > 0 && !result ? (
        <View style={styles.recentWrap}>
          <Text style={styles.recentLabel}>Recent:</Text>
          {recentChecked.map((rc) => {
            const rcTone: BadgeTone =
              rc.verdict === 'HIGH_RISK'
                ? 'red'
                : rc.verdict === 'MODERATE_RISK'
                  ? 'amber'
                  : rc.verdict === 'ISSUER_MANAGED'
                    ? 'purple'
                    : 'emerald'
            return (
              <Pressable
                key={rc.address}
                style={styles.recentChip}
                onPress={() => void runInspect(rc.address)}
              >
                <Text style={styles.recentText}>{rc.symbol}</Text>
                <TagPill label={`${rc.score}`} tone={rcTone} />
              </Pressable>
            )
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={theme.emerald} size="large" />
          <Text style={styles.muted}>Fetching CoinGecko Onchain, Bundle & RWA data...</Text>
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
              onPress={() => {
                setResult(null)
                setError(null)
                setInput('')
              }}
            >
              <Text style={styles.backText}>← Back to Home Categories</Text>
            </Pressable>
            <Pressable onPress={() => void handleManualRefresh()}>
              <Text style={styles.backText}>↻ Refresh Token</Text>
            </Pressable>
          </View>

          <View style={styles.tokenHeader}>
            <TokenAvatar
              symbol={result.token.symbol}
              tone={result.assessment.mode === 'RWA_FAIR_PRICE' ? 'purple' : 'amber'}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.badgeWrapRow}>
                <Text style={styles.tokenName}>
                  {result.token.symbol} • {result.token.name}
                </Text>
                <TagPill
                  label={
                    result.assessment.mode === 'RWA_FAIR_PRICE'
                      ? 'RWA / VERIFIED'
                      : 'MEME / LONG-TAIL'
                  }
                  tone={result.assessment.mode === 'RWA_FAIR_PRICE' ? 'purple' : 'amber'}
                />
              </View>
              <Text style={styles.muted}>
                Pool Age {formatAge(result.security.poolAgeMinutes)} •{' '}
                {result.token.primaryDex ?? 'Solana DEX'}
                {result.security.holderCount !== null
                  ? ` • ${Math.round(result.security.holderCount).toLocaleString()} holders`
                  : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={styles.priceText}>{formatUsd(result.token.priceUsd)}</Text>
              {result.token.priceChange24hPct !== null ? (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: result.token.priceChange24hPct >= 0 ? theme.emerald : theme.red,
                  }}
                >
                  {result.token.priceChange24hPct >= 0 ? '+' : ''}
                  {result.token.priceChange24hPct.toFixed(2)}%
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.utilityRow}>
            <Pressable style={styles.utilityBtn} onPress={handleCopyCa}>
              <Text style={styles.utilityBtnText}>
                {copiedCa
                  ? '✓ CA Copied!'
                  : `Copy CA: ${result.token.address.slice(0, 5)}...${result.token.address.slice(-4)}`}
              </Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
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
              onPress={() =>
                void WebBrowser.openBrowserAsync(
                  `https://dexscreener.com/solana/${encodeURIComponent(result.token.primaryPoolAddress ?? result.token.address)}`,
                )
              }
            >
              <Text style={styles.utilityBtnText}>DexScreener ↗</Text>
            </Pressable>
          </View>

          <View style={[styles.verdictBanner, { backgroundColor: verdictBg }]}>
            <Text style={[styles.verdictLabel, { color: verdictColor }]}>
              {result.assessment.verdict.replace('_', ' ')} • {result.assessment.score}/100
            </Text>
            <Text style={styles.verdictSub}>
              {result.assessment.mode === 'RWA_FAIR_PRICE'
                ? 'Issuer Authority (Standard RWA) • TapCheck Model'
                : 'Long-Tail Safety & Bundle Model • TapCheck'}
            </Text>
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

          <SparklineChart
            points={result.chart24h}
            positive={(result.token.priceChange24hPct ?? 0) >= 0}
          />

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

              <View style={styles.intelTabs}>
                {(['bundle', 'smart', 'holders'] as const).map((k) => {
                  const active = intelTab === k
                  const label =
                    k === 'bundle'
                      ? 'Bundle & Dev'
                      : k === 'smart'
                        ? `Smart (${result.memecoinIntel?.smartWallets.length ?? 0})`
                        : `Holders (${result.memecoinIntel?.topHolders.length ?? 0})`
                  return (
                    <Pressable
                      key={k}
                      style={[styles.intelTabBtn, active && styles.intelTabBtnActive]}
                      onPress={() => setIntelTab(k)}
                    >
                      <Text style={[styles.intelTabText, active && { color: theme.emerald }]}>
                        {label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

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
                onPress={() => void handleQuickAlert(result.rwa ? 'spread' : 'lp')}
              >
                <Text style={styles.utilityBtnText}>
                  {result.rwa ? '+ Spread <= 0.5%' : '+ LP Drop 20%'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.utilityBtn}
                onPress={() => void handleQuickAlert('dip')}
              >
                <Text style={styles.utilityBtnText}>+ Dip -10%</Text>
              </Pressable>
              <Pressable
                style={styles.utilityBtn}
                onPress={() => void handleQuickAlert('pump')}
              >
                <Text style={styles.utilityBtnText}>+ Pump +25%</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            style={styles.primaryBtn}
            disabled={signing}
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
            <Pressable onPress={() => void handleManualRefresh()}>
              <Text style={styles.backText}>{refreshing ? 'Refreshing...' : '↻ Refresh Feed'}</Text>
            </Pressable>
          </View>

          <View style={styles.categoryTabsRow}>
            {(
              [
                {
                  key: 'memes',
                  label: `Memes (${catItems.memes.length})`,
                  tone: 'amber',
                },
                {
                  key: 'rwa',
                  label: `Stocks & RWA (${catItems.rwa.length})`,
                  tone: 'purple',
                },
                {
                  key: 'vetted',
                  label: `Bluechips (${catItems.vetted.length})`,
                  tone: 'emerald',
                },
              ] as const
            ).map((cat) => {
              const active = activeCategory === cat.key
              const c = toneColors(cat.tone)
              return (
                <Pressable
                  key={cat.key}
                  style={[
                    styles.categoryTabBtn,
                    active && { backgroundColor: c.bg, borderColor: c.border },
                  ]}
                  onPress={() => setActiveCategory(cat.key)}
                >
                  <Text
                    style={[
                      styles.categoryTabText,
                      active && { color: c.fg, fontWeight: '800' },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Text style={styles.categoryDesc}>
            {activeCategory === 'memes'
              ? 'Top trending Solana memecoins — tap any coin for bundle signals, smart wallets, and top holders.'
              : activeCategory === 'rwa'
                ? 'Verified Solana tokenized stocks & gold — tap to check Fair-Price Spread vs reference market.'
                : 'Vetted high-GT-score liquid Solana pools — tap to inspect liquidity depth and holder distribution.'}
          </Text>

          {activeCategoryItems.length === 0 ? (
            <Text style={styles.muted}>Loading Top 10 live category feed from CoinGecko...</Text>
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
                  <Pressable
                    key={`${item.query}-${idx}`}
                    style={styles.featuredRow}
                    onPress={() => void runInspect(item.query)}
                  >
                    <Text style={styles.rankNum}>{idx + 1}</Text>
                    <TokenAvatar symbol={item.symbol} tone={itemTone} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.badgeWrapRow}>
                        <Text style={styles.featuredSymbol}>{item.symbol}</Text>
                        <TagPill label={itemTagLabel} tone={itemTone} />
                      </View>
                      <Text style={styles.muted} numberOfLines={1}>
                        {item.name}
                        {item.liquidityOrVolumeUsd !== null
                          ? ` • LP ${formatUsd(item.liquidityOrVolumeUsd)}`
                          : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 3 }}>
                      <Text style={styles.metricVal}>{formatUsd(item.priceUsd)}</Text>
                      {item.change24hPct !== null ? (
                        <TagPill
                          label={`${item.change24hPct >= 0 ? '+' : ''}${item.change24hPct.toFixed(2)}%`}
                          tone={item.change24hPct >= 0 ? 'emerald' : 'red'}
                        />
                      ) : (
                        <Text style={styles.inspectLink}>Inspect →</Text>
                      )}
                    </View>
                  </Pressable>
                )
              })}

              {catHasMore[activeCategory] ? (
                <Pressable
                  style={styles.loadMoreBtn}
                  disabled={loadingMore}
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
  const color =
    tone === 'bad'
      ? theme.red
      : tone === 'warn'
        ? theme.amber
        : tone === 'good'
          ? theme.emerald
          : theme.text
  return (
    <View style={styles.metricCell}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricVal, { color }]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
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
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  presetText: { color: theme.text, fontSize: 12, fontWeight: '700' },
  recentWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  recentLabel: { color: theme.textMuted, fontSize: 11, fontWeight: '700' },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  recentText: { color: theme.text, fontSize: 11, fontWeight: '700' },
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
  backText: { color: theme.emerald, fontSize: 12, fontWeight: '700' },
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
  priceText: { color: theme.text, fontSize: 17, fontWeight: '800' },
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
  verdictBanner: { borderRadius: 12, padding: 12, alignItems: 'center', gap: 2 },
  verdictLabel: { fontSize: 16, fontWeight: '800', letterSpacing: 0.4 },
  verdictSub: { color: theme.textMuted, fontSize: 11 },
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
})
