import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppConfig } from '@/constants/app-config'
import { theme, type Tone } from '@/constants/theme'
import { PageHeading, SectionHeading, WorkspaceButton, workspaceStyles } from '@/components/ui/workspace-ui'
import { TokenRow } from '@/components/ui/token-row'
import { Pill } from '@/components/ui/pill'
import { SkeletonRow } from '@/components/ui/skeleton'
import { LogOut, UserSearch, Wallet as WalletIcon } from 'lucide-react-native'
import { hasHoldingPrice, walletHoldingIdentity, walletHoldingsView } from './wallet-holdings'
import { fetchWalletSentinel, inspectableMint, type WalletResponse } from '@/services/tapcheck-api'
import { recordPnlSnapshot, toChartSeries, type PnlSnapshot } from '@/services/pnl-history'
import { SparklineChart } from '@/components/sparkline-chart'

type HoldingTag = WalletResponse['holdings'][number]['riskTag']

/**
 * Holding badge per risk tag coming from the backend classifier
 * (SAFE / RWA / MEME / TRACKED / WATCH, plus the legacy RISK).
 */
function holdingTagStyle(tag: HoldingTag): { tone: Tone; badge: string } {
  switch (tag) {
    case 'RWA':
      return { tone: 'purple', badge: 'RWA' }
    case 'SAFE':
      return { tone: 'emerald', badge: 'verified' }
    case 'MEME':
      return { tone: 'amber', badge: 'meme' }
    case 'DEFI':
      return { tone: 'blue', badge: 'defi' }
    case 'TRACKED':
      return { tone: 'neutral', badge: 'indexed' }
    case 'RISK':
      return { tone: 'red', badge: 'high risk' }
    default:
      return { tone: 'neutral', badge: 'long-tail' }
  }
}

interface WalletTabProps {
  inspectedWallet: string | null
  refreshNonce: number
  onClearInspectedWallet: () => void
  onSelectToken: (tokenAddress: string) => void
}

/** SGT badge text: a failed lookup must not read as "this phone has no SGT". */
export function sgtBadgeLabel(seeker: WalletResponse['seeker']): string {
  if (seeker.hasGenesisToken) return 'SGT VERIFIED'
  return seeker.sgtStatus === 'unknown' ? 'SGT UNCHECKED' : 'NO SGT'
}

function formatSignedUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/A'
  const sign = val >= 0 ? '+' : '-'
  return `${sign}$${Math.abs(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function WalletTab({ inspectedWallet, refreshNonce, onClearInspectedWallet, onSelectToken }: WalletTabProps) {
  const { account, connect, disconnect } = useSeekerWallet()

  const [previewSample, setPreviewSample] = useState(false)
  const [manualWalletInput, setManualWalletInput] = useState('')
  const [manualWalletQuery, setManualWalletQuery] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [walletResult, setWalletResult] = useState<{ query: string; data: WalletResponse } | null>(null)
  const [historyResult, setHistoryResult] = useState<{ query: string; points: PnlSnapshot[] } | null>(null)
  const walletRequest = useRef(0)
  const [hideUnpriced, setHideUnpriced] = useState(true)
  const [walletAction, setWalletAction] = useState<'connect' | 'disconnect' | null>(null)
  const [walletActionError, setWalletActionError] = useState<string | null>(null)
  const walletActionLock = useRef(false)
  const isWebPreview = Platform.OS === 'web'
  const activeAddress =
    inspectedWallet ?? manualWalletQuery ?? (previewSample ? AppConfig.sampleActiveWallet : (account?.address ?? null))
  const walletData = walletResult?.query === activeAddress ? walletResult.data : null
  const pnlHistory = historyResult?.query === activeAddress ? historyResult.points : []
  const allHoldings = walletData?.holdings ?? []
  const { holdings: visibleHoldings, unpricedCount } = walletHoldingsView(allHoldings, hideUnpriced)

  const loadWallet = useCallback(async () => {
    const request = ++walletRequest.current
    setError(null)
    if (!activeAddress) {
      setWalletResult(null)
      setHistoryResult(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await fetchWalletSentinel(activeAddress)
      if (request !== walletRequest.current) return
      setWalletResult({ query: activeAddress, data: res })
      // Local snapshots are best-effort and must not change the active wallet.
      void recordPnlSnapshot(activeAddress, {
        totalValueUsd: res.portfolio.totalValueUsd,
        realisedPnlUsd: res.portfolio.realisedPnlUsd,
        unrealisedPnlUsd: res.portfolio.unrealisedPnlUsd,
      })
        .then((points) => {
          if (request === walletRequest.current) setHistoryResult({ query: activeAddress, points })
        })
        .catch(() => undefined)
    } catch (err) {
      if (request === walletRequest.current) setError(err instanceof Error ? err.message : 'Failed to load wallet')
    } finally {
      if (request === walletRequest.current) setLoading(false)
    }
  }, [activeAddress])

  useEffect(() => {
    void loadWallet()
    return () => {
      walletRequest.current += 1
    }
  }, [loadWallet, refreshNonce])

  const runWalletAction = async (action: 'connect' | 'disconnect', run: () => Promise<unknown>) => {
    if (walletActionLock.current) return
    walletActionLock.current = true
    setWalletAction(action)
    setWalletActionError(null)
    try {
      await run()
    } catch (err) {
      const label = action === 'connect' ? 'Connection' : 'Disconnect'
      const detail = err instanceof Error && err.message ? ` ${err.message}` : ''
      setWalletActionError(`${label} failed or was cancelled.${detail}`)
    } finally {
      walletActionLock.current = false
      setWalletAction(null)
    }
  }

  return (
    <ScrollView
      contentContainerStyle={workspaceStyles.scroll}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void loadWallet()} tintColor={theme.emerald} />
      }
    >
      <PageHeading
        eyebrow="Portfolio"
        title="Wallet"
        description="Connect your Seeker wallet or look up any Solana account."
        icon={<WalletIcon size={21} color={theme.accent} />}
      />
      <View style={workspaceStyles.panel}>
        <View style={styles.heroTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroKicker}>WALLET SENTINEL</Text>
            <Text style={styles.handleText} numberOfLines={1}>
              {walletData?.skrDomain ??
                (activeAddress ? `${activeAddress.slice(0, 4)}…${activeAddress.slice(-4)}` : 'Not connected')}
            </Text>
          </View>
          <Pill label="READ-ONLY" tone="neutral" />
        </View>

        <View style={styles.badgeLine}>
          {walletData ? (
            <Pill
              label={sgtBadgeLabel(walletData.seeker)}
              tone={walletData.seeker.hasGenesisToken ? 'emerald' : 'neutral'}
            />
          ) : null}
          {previewSample ? <Pill label="SAMPLE · READ-ONLY" tone="purple" /> : null}
          {inspectedWallet || manualWalletQuery ? <Pill label="INSPECTING" tone="purple" /> : null}
        </View>

        {isWebPreview ? (
          <Text style={workspaceStyles.body}>
            Web preview is read-only. Connect your wallet in the Android app to look up its public address.
          </Text>
        ) : (
          <>
            <WorkspaceButton
              testID={account ? 'wallet-disconnect' : 'wallet-connect'}
              label={
                walletAction === 'connect'
                  ? 'Connecting...'
                  : walletAction === 'disconnect'
                    ? 'Disconnecting...'
                    : account
                      ? 'Disconnect wallet'
                      : 'Connect Seeker wallet'
              }
              disabled={walletAction !== null}
              quiet={Boolean(account)}
              onPress={() =>
                void (account ? runWalletAction('disconnect', disconnect) : runWalletAction('connect', connect))
              }
              icon={account ? <LogOut size={15} color={theme.accent} /> : <WalletIcon size={15} color={theme.accent} />}
            />
          </>
        )}
        {walletActionError ? (
          <Text testID="wallet-action-error" accessibilityRole="alert" style={{ color: theme.red }}>
            {walletActionError}
          </Text>
        ) : null}
      </View>

      <View style={workspaceStyles.panel}>
        <SectionHeading title="Wallet lookup" detail="Read-only inspection. No connection required." />
        <View style={styles.walletSearchRow}>
          <UserSearch size={15} color={theme.textDisabled} strokeWidth={2.4} />
          <TextInput
            placeholder="Inspect wallet address or .skr"
            placeholderTextColor={theme.textMuted}
            value={manualWalletInput}
            onChangeText={setManualWalletInput}
            onSubmitEditing={() => {
              const clean = manualWalletInput.trim()
              if (clean) {
                onClearInspectedWallet()
                setPreviewSample(false)
                setManualWalletQuery(clean)
              }
            }}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.walletInput}
          />
          <Pressable
            style={styles.walletGoBtn}
            accessibilityRole="button"
            accessibilityLabel="Inspect the entered wallet address"
            onPress={() => {
              const clean = manualWalletInput.trim()
              if (clean) {
                onClearInspectedWallet()
                setPreviewSample(false)
                setManualWalletQuery(clean)
              }
            }}
          >
            <Text style={styles.primaryBtnText}>Look up</Text>
          </Pressable>
        </View>

        {inspectedWallet || manualWalletQuery ? (
          <Pressable
            style={[styles.previewToggle, { borderColor: theme.purple, backgroundColor: theme.purpleBg }]}
            accessibilityRole="button"
            accessibilityLabel="Return to the connected wallet"
            onPress={() => {
              onClearInspectedWallet()
              setManualWalletQuery(null)
              setManualWalletInput('')
            }}
          >
            <Text style={[styles.previewToggleText, { color: '#D7B5FF', fontWeight: '700' }]}>
              Inspecting Wallet ({(inspectedWallet ?? manualWalletQuery ?? '').slice(0, 12)}...) • Tap to return
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={styles.previewToggle}
            accessibilityRole="button"
            accessibilityLabel={previewSample ? 'Return to the connected wallet' : 'View a sample active wallet'}
            onPress={() => setPreviewSample((v) => !v)}
          >
            <Text style={styles.previewToggleText}>
              {previewSample
                ? 'Viewing Sample Active Wallet (Read-Only) • Tap to return'
                : 'Wallet empty? Tap to Preview Sample Active Wallet (Read-Only)'}
            </Text>
          </Pressable>
        )}
      </View>

      {loading ? (
        <View style={styles.card}>
          <Text style={styles.muted}>Loading CoinGecko wallet balances, PnL &amp; insights…</Text>
          <View style={{ marginTop: 12 }}>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        </View>
      ) : null}

      {error ? (
        <View style={[styles.card, { borderColor: theme.red }]}>
          <Text style={{ color: theme.red, fontWeight: '700' }}>Wallet Error</Text>
          <Text style={styles.bodyText}>{error}</Text>
        </View>
      ) : null}

      {walletData && !loading ? (
        <>
          <View style={styles.portfolioCard}>
            <View style={styles.portTop}>
              <Text style={styles.portKicker}>PORTFOLIO VALUE</Text>
              {walletData.seeker.hasGenesisToken ? <Pill label="SGT" tone="emerald" /> : null}
            </View>
            <Text style={styles.bigBalance}>
              ${walletData.portfolio.totalValueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </Text>
            <Text style={styles.portSub}>{walletData.skrDomain ?? 'Solana wallet'} / Mainnet portfolio data</Text>
            <View style={styles.pnlRow}>
              <View style={styles.pnlTile}>
                <Text style={styles.pnlLabel}>REALISED</Text>
                <Text
                  style={[
                    styles.pnlValue,
                    {
                      color: (walletData.portfolio.realisedPnlUsd ?? 0) >= 0 ? theme.emerald : theme.red,
                    },
                  ]}
                >
                  {formatSignedUsd(walletData.portfolio.realisedPnlUsd)}
                </Text>
              </View>
              <View style={styles.pnlTile}>
                <Text style={styles.pnlLabel}>UNREALISED</Text>
                <Text
                  style={[
                    styles.pnlValue,
                    {
                      color: (walletData.portfolio.unrealisedPnlUsd ?? 0) >= 0 ? theme.emerald : theme.red,
                    },
                  ]}
                >
                  {formatSignedUsd(walletData.portfolio.unrealisedPnlUsd)}
                </Text>
              </View>
              <View style={styles.pnlTile}>
                <Text style={styles.pnlLabel}>SKR</Text>
                <Text style={[styles.pnlValue, { color: theme.text }]}>
                  {walletData.seeker.skrBalance.toLocaleString()}
                </Text>
              </View>
            </View>

            {(() => {
              const series = toChartSeries(pnlHistory)
              if (series.length < 2) return null
              return (
                <View style={{ marginTop: 10 }}>
                  <SparklineChart
                    points={series}
                    positive={series[series.length - 1].price >= series[0].price}
                    label="Portfolio value (this device)"
                  />
                </View>
              )
            })()}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Holdings ({visibleHoldings.length}/{allHoldings.length})
            </Text>
            <View style={workspaceStyles.row}>
              <Text style={[workspaceStyles.body, { flex: 1 }]}>Hide unpriced tokens</Text>
              <Switch
                testID="wallet-hide-unpriced"
                accessibilityLabel="Hide unpriced tokens"
                value={hideUnpriced}
                onValueChange={setHideUnpriced}
                trackColor={{ true: theme.accentStroke }}
              />
            </View>
            {hideUnpriced && unpricedCount > 0 ? (
              <Text style={styles.muted}>{unpricedCount} without a price hidden. Turn off the filter to see them.</Text>
            ) : null}
            {visibleHoldings.length === 0 ? (
              <Text style={styles.muted}>
                {allHoldings.length > 0
                  ? 'None of the reported holdings have a price.'
                  : 'No holdings reported for this wallet.'}
              </Text>
            ) : (
              visibleHoldings.map((h) => {
                const priced = hasHoldingPrice(h)
                const { tone, badge } = holdingTagStyle(h.riskTag)
                return (
                  <TokenRow
                    key={`${h.address}-${h.symbol}`}
                    {...walletHoldingIdentity(h)}
                    price={
                      priced ? `$${h.valueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : 'No price'
                    }
                    changePct={priced ? h.priceChange24hPct : null}
                    badge={priced ? badge : 'UNPRICED'}
                    tone={priced ? tone : 'neutral'}
                    onPress={() => {
                      if (h.address && h.address.length >= 32) onSelectToken(inspectableMint(h.address))
                    }}
                  />
                )
              })
            )}
          </View>

          {walletData.insights.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>CoinGecko AI Insights</Text>
              {walletData.insights.map((ins) => (
                <View key={ins.id} style={styles.insightRow}>
                  <Text style={styles.insightTitle}>{ins.title}</Text>
                  {ins.summary ? <Text style={styles.muted}>{ins.summary}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.attribution}>{walletData.attribution}</Text>
        </>
      ) : null}
    </ScrollView>
  )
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
    gap: 10,
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  heroKicker: { color: theme.purpleText, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.4 },
  badgeLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  handleText: { color: theme.text, fontSize: 18, fontWeight: '800' },
  sgtBadge: {
    backgroundColor: theme.purpleBg,
    borderColor: theme.purple,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  sgtText: { color: '#D7B5FF', fontSize: 11, fontWeight: '700' },
  netPill: {
    backgroundColor: theme.surface,
    borderColor: theme.emerald,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  netPillText: { color: theme.emerald, fontSize: 12, fontWeight: '700' },
  walletControls: { flexDirection: 'row', gap: 10 },
  walletSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 5,
    height: 48,
  },
  walletInput: {
    flex: 1,
    color: theme.text,
    fontSize: 13,
    paddingVertical: 0,
    backgroundColor: 'transparent',
  },
  walletGoBtn: {
    backgroundColor: theme.accentWash,
    borderRadius: 10,
    paddingHorizontal: 13,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    backgroundColor: theme.accentWash,
    borderColor: theme.accentStroke,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: theme.text, fontWeight: '800', fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.bgSoft,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: theme.text, fontWeight: '700', fontSize: 13 },
  signStatus: { color: theme.emerald, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  previewToggle: {
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  previewToggleText: { color: theme.textMuted, fontSize: 12, textAlign: 'center' },
  centerBox: { padding: 28, alignItems: 'center', gap: 10 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 16,
    gap: 10,
  },
  portfolioCard: {
    backgroundColor: theme.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.emeraldBorder,
    padding: 16,
    gap: 4,
  },
  portTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  portKicker: { color: theme.textDisabled, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.2 },
  portSub: { color: theme.textMuted, fontSize: 11.5, fontWeight: '600' },
  bigBalance: { color: theme.text, fontSize: 34, fontWeight: '900', letterSpacing: -1.2, marginTop: 2 },
  pnlRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  pnlTile: {
    flex: 1,
    backgroundColor: theme.bgSoft,
    borderWidth: 1,
    borderColor: theme.borderSoft,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  pnlLabel: { color: theme.textDisabled, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  pnlValue: { fontSize: 13, fontWeight: '800', marginTop: 4 },
  sectionTitle: { color: theme.text, fontSize: 15, fontWeight: '700' },
  holdingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  holdingSymbol: { color: theme.text, fontSize: 14, fontWeight: '700' },
  holdingVal: { color: theme.text, fontSize: 14, fontWeight: '700' },
  holdingBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  tagText: { color: theme.emerald, fontSize: 11, fontWeight: '700' },
  insightRow: { gap: 3, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 },
  insightTitle: { color: theme.text, fontSize: 13, fontWeight: '700' },
  muted: { color: theme.textMuted, fontSize: 12 },
  bodyText: { color: theme.text, fontSize: 13 },
  attribution: { color: theme.textMuted, fontSize: 11, textAlign: 'center', fontWeight: '600' },
})
