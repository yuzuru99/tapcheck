import { getAddMemoInstruction } from '@solana-program/memo'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppConfig } from '@/constants/app-config'
import { theme, type Tone } from '@/constants/theme'
import { TokenRow } from '@/components/ui/token-row'
import { Pill } from '@/components/ui/pill'
import { SkeletonRow } from '@/components/ui/skeleton'
import { LogOut, PenLine, UserSearch, Wallet as WalletIcon } from 'lucide-react-native'
import { useNetwork } from '@/features/network/use-network'
import { fetchWalletSentinel, type WalletResponse } from '@/services/tapcheck-api'
import { loadPnlHistory, recordPnlSnapshot, toChartSeries, type PnlSnapshot } from '@/services/pnl-history'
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
  onSgtStatusChange: (hasSgt: boolean) => void
}

function formatSignedUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/A'
  const sign = val >= 0 ? '+' : '-'
  return `${sign}$${Math.abs(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function WalletTab({
  inspectedWallet,
  refreshNonce,
  onClearInspectedWallet,
  onSelectToken,
  onSgtStatusChange,
}: WalletTabProps) {
  const { account, connect, disconnect, sendTransactions } = useSeekerWallet()
  const { networks, selectedNetwork, setSelectedNetwork } = useNetwork()

  const [previewSample, setPreviewSample] = useState(false)
  const [manualWalletInput, setManualWalletInput] = useState('')
  const [manualWalletQuery, setManualWalletQuery] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [walletData, setWalletData] = useState<WalletResponse | null>(null)
  const [pnlHistory, setPnlHistory] = useState<PnlSnapshot[]>([])
  const [signStatus, setSignStatus] = useState<string | null>(null)
  const [txSignature, setTxSignature] = useState<string | null>(null)

  const activeAddress =
    inspectedWallet ??
    manualWalletQuery ??
    (previewSample ? AppConfig.sampleActiveWallet : account?.address ?? null)

  const isOwnConnectedWallet =
    !inspectedWallet &&
    !manualWalletQuery &&
    !previewSample &&
    Boolean(account?.address) &&
    activeAddress === account?.address

  useEffect(() => {
    if (!activeAddress) {
      setPnlHistory([])
      return
    }
    void loadPnlHistory(activeAddress).then(setPnlHistory)
  }, [activeAddress])

  const loadWallet = useCallback(async () => {
    if (!activeAddress) {
      setWalletData(null)
      if (!inspectedWallet && !previewSample) {
        onSgtStatusChange(false)
      }
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetchWalletSentinel(activeAddress)
      setWalletData(res)
      // CoinGecko only serves current PnL, so the trend is snapshotted locally.
      void recordPnlSnapshot(activeAddress, {
        totalValueUsd: res.portfolio.totalValueUsd,
        realisedPnlUsd: res.portfolio.realisedPnlUsd,
        unrealisedPnlUsd: res.portfolio.unrealisedPnlUsd,
      }).then(setPnlHistory)
      if (isOwnConnectedWallet) {
        onSgtStatusChange(res.seeker.hasGenesisToken)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet')
    } finally {
      setLoading(false)
    }
  }, [activeAddress, inspectedWallet, isOwnConnectedWallet, onSgtStatusChange, previewSample])

  useEffect(() => {
    void loadWallet()
  }, [loadWallet, refreshNonce])

  const handleToggleNetwork = () => {
    const next = networks.find((n) => n.id !== selectedNetwork.id) ?? networks[0]
    if (next) setSelectedNetwork(next)
  }

  const handleDevnetTestSign = async () => {
    setSignStatus(null)
    setTxSignature(null)
    try {
      const signer = account ?? (await connect())
      const sig = await sendTransactions([
        getAddMemoInstruction({
          memo: `TapCheck Seeker Session Verified for ${signer.address}`,
        }),
      ])
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setTxSignature(sig)
      setSignStatus(`Signed onchain! Tap to view Tx ${sig.slice(0, 14)}... on Solscan`)
    } catch (err) {
      setSignStatus(err instanceof Error ? err.message : 'Signing failed or cancelled')
    }
  }

  const isDevnet = selectedNetwork.id.includes('devnet')

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadWallet()}
          tintColor={theme.emerald}
        />
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroGlow} pointerEvents="none" />
        <View style={styles.heroTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroKicker}>WALLET SENTINEL</Text>
            <Text style={styles.handleText} numberOfLines={1}>
              {walletData?.skrDomain ??
                (activeAddress
                  ? `${activeAddress.slice(0, 4)}…${activeAddress.slice(-4)}`
                  : 'Not connected')}
            </Text>
          </View>
          <Pressable
            style={[styles.netPill, { borderColor: isDevnet ? theme.amber : theme.emerald }]}
            onPress={handleToggleNetwork}
            accessibilityRole="button"
            accessibilityLabel={`Network ${isDevnet ? 'devnet' : 'mainnet'}, tap to switch`}
          >
            <Text
              style={[styles.netPillText, { color: isDevnet ? theme.amber : theme.emerald }]}
            >
              {isDevnet ? 'DEVNET' : 'MAINNET'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.badgeLine}>
          {walletData?.seeker.hasGenesisToken ? (
            <Pill label="SGT VERIFIED" tone="emerald" />
          ) : (
            <Pill label="NO SGT" tone="neutral" />
          )}
          {previewSample ? <Pill label="SAMPLE · READ-ONLY" tone="purple" /> : null}
          {inspectedWallet || manualWalletQuery ? (
            <Pill label="INSPECTING" tone="purple" />
          ) : null}
        </View>

        <View style={styles.walletControls}>
          {account ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => void disconnect()}
              accessibilityRole="button"
              accessibilityLabel="Disconnect wallet"
            >
              <LogOut size={13} color={theme.text} strokeWidth={2.4} />
              <Text style={styles.secondaryBtnText}>Disconnect</Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => void connect()}
              accessibilityRole="button"
              accessibilityLabel="Connect Seeker wallet"
            >
              <WalletIcon size={14} color={theme.inkOnAccent} strokeWidth={2.6} />
              <Text style={styles.primaryBtnText}>Connect Seeker / MWA</Text>
            </Pressable>
          )}
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => void handleDevnetTestSign()}
            accessibilityRole="button"
            accessibilityLabel="Test MWA sign"
          >
            <PenLine size={13} color={theme.text} strokeWidth={2.4} />
            <Text style={styles.secondaryBtnText}>Test sign</Text>
          </Pressable>
        </View>

        {signStatus ? (
          <Pressable
            disabled={!txSignature}
            accessibilityRole="button"
            accessibilityLabel="Open the signed transaction on Solscan"
            onPress={() => {
              if (txSignature) {
                const clusterParam = isDevnet ? '?cluster=devnet' : ''
                void WebBrowser.openBrowserAsync(
                  `https://solscan.io/tx/${encodeURIComponent(txSignature)}${clusterParam}`,
                )
              }
            }}
          >
            <Text style={[styles.signStatus, txSignature && { textDecorationLine: 'underline' }]}>
              {signStatus}
            </Text>
          </Pressable>
        ) : null}
      </View>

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
            <Text style={styles.portSub}>
              {walletData.skrDomain ?? 'Solana wallet'} · {isDevnet ? 'Devnet' : 'Mainnet'}
            </Text>
            <View style={styles.pnlRow}>
              <View style={styles.pnlTile}>
                <Text style={styles.pnlLabel}>REALISED</Text>
                <Text
                  style={[
                    styles.pnlValue,
                    {
                      color:
                        (walletData.portfolio.realisedPnlUsd ?? 0) >= 0 ? theme.emerald : theme.red,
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
                      color:
                        (walletData.portfolio.unrealisedPnlUsd ?? 0) >= 0
                          ? theme.emerald
                          : theme.red,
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
            <Text style={styles.sectionTitle}>Holdings ({walletData.holdings.length})</Text>
            {walletData.holdings.length === 0 ? (
              <Text style={styles.muted}>
                No priced Solana holdings found for this wallet.
              </Text>
            ) : (
              walletData.holdings.slice(0, 12).map((h) => {
                const { tone, badge } = holdingTagStyle(h.riskTag)
                return (
                  <TokenRow
                    key={`${h.address}-${h.symbol}`}
                    symbol={h.symbol}
                    meta={h.name}
                    price={`$${h.valueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                    changePct={h.priceChange24hPct}
                    badge={badge}
                    tone={tone}
                    onPress={() => {
                      if (h.address && h.address.length >= 32) onSelectToken(h.address)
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
  heroGlow: {
    position: 'absolute',
    top: -80,
    right: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(61,220,151,0.10)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  heroKicker: { color: theme.emerald, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.4 },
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
    backgroundColor: theme.emerald,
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
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: theme.inkOnAccent, fontWeight: '800', fontSize: 13 },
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
