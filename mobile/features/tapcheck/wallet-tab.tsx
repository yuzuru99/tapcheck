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
import { theme } from '@/constants/theme'
import { useNetwork } from '@/features/network/use-network'
import { fetchWalletSentinel, type WalletResponse } from '@/services/tapcheck-api'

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
      <View style={styles.topRow}>
        <View style={styles.identityRow}>
          <Text style={styles.handleText}>
            {walletData?.skrDomain ??
              (activeAddress
                ? `${activeAddress.slice(0, 4)}...${activeAddress.slice(-4)}`
                : 'Not Connected')}
          </Text>
          {walletData?.seeker.hasGenesisToken ? (
            <View style={styles.sgtBadge}>
              <Text style={styles.sgtText}>SGT Verified</Text>
            </View>
          ) : null}
        </View>
        <Pressable style={styles.netPill} onPress={handleToggleNetwork}>
          <Text style={styles.netPillText}>{isDevnet ? 'Devnet' : 'Mainnet'}</Text>
        </Pressable>
      </View>

      <View style={styles.walletControls}>
        {account ? (
          <Pressable style={styles.secondaryBtn} onPress={() => void disconnect()}>
            <Text style={styles.secondaryBtnText}>Disconnect</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.primaryBtn} onPress={() => void connect()}>
            <Text style={styles.primaryBtnText}>Connect Seeker / MWA</Text>
          </Pressable>
        )}
        <Pressable style={styles.secondaryBtn} onPress={() => void handleDevnetTestSign()}>
          <Text style={styles.secondaryBtnText}>Test MWA Sign</Text>
        </Pressable>
      </View>

      {signStatus ? (
        <Pressable
          disabled={!txSignature}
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

      <View style={styles.walletSearchRow}>
        <TextInput
          placeholder="Inspect any Solana wallet or .skr domain"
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
        <View style={styles.centerBox}>
          <ActivityIndicator color={theme.emerald} size="large" />
          <Text style={styles.muted}>Loading CoinGecko Wallet Balances, PnL & Insights...</Text>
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
          <View style={styles.card}>
            <Text style={styles.muted}>Portfolio Value (Solana)</Text>
            <Text style={styles.bigBalance}>
              ${walletData.portfolio.totalValueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </Text>
            <View style={styles.pnlRow}>
              <Text style={styles.muted}>
                Realised:{' '}
                <Text
                  style={{
                    color:
                      (walletData.portfolio.realisedPnlUsd ?? 0) >= 0
                        ? theme.emerald
                        : theme.red,
                    fontWeight: '700',
                  }}
                >
                  {formatSignedUsd(walletData.portfolio.realisedPnlUsd)}
                </Text>
              </Text>
              <Text style={styles.muted}>
                Unrealised:{' '}
                <Text
                  style={{
                    color:
                      (walletData.portfolio.unrealisedPnlUsd ?? 0) >= 0
                        ? theme.emerald
                        : theme.red,
                    fontWeight: '700',
                  }}
                >
                  {formatSignedUsd(walletData.portfolio.unrealisedPnlUsd)}
                </Text>
              </Text>
            </View>
            <Text style={styles.muted}>
              SKR Balance:{' '}
              <Text style={{ color: theme.text, fontWeight: '700' }}>
                {walletData.seeker.skrBalance.toLocaleString()} SKR
              </Text>
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Holdings ({walletData.holdings.length})</Text>
            {walletData.holdings.length === 0 ? (
              <Text style={styles.muted}>
                No priced Solana holdings found for this wallet.
              </Text>
            ) : (
              walletData.holdings.slice(0, 12).map((h) => (
                <Pressable
                  key={`${h.address}-${h.symbol}`}
                  style={styles.holdingRow}
                  onPress={() => {
                    if (h.address && h.address.length >= 32) onSelectToken(h.address)
                  }}
                >
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.holdingSymbol}>{h.symbol}</Text>
                        <View
                          style={[
                            styles.holdingBadge,
                            {
                              backgroundColor:
                                h.riskTag === 'RWA'
                                  ? theme.purpleBg
                                  : h.riskTag === 'SAFE'
                                    ? theme.emeraldBg
                                    : h.riskTag === 'RISK'
                                      ? theme.redBg
                                      : theme.amberBg,
                              borderColor:
                                h.riskTag === 'RWA'
                                  ? theme.purple
                                  : h.riskTag === 'SAFE'
                                    ? theme.emerald
                                    : h.riskTag === 'RISK'
                                      ? theme.red
                                      : theme.amber,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: '800',
                              color:
                                h.riskTag === 'RWA'
                                  ? theme.purpleText
                                  : h.riskTag === 'SAFE'
                                    ? theme.emerald
                                    : h.riskTag === 'RISK'
                                      ? theme.red
                                      : theme.amber,
                            }}
                          >
                            {h.riskTag === 'RWA'
                              ? 'RWA STOCK'
                              : h.riskTag === 'SAFE'
                                ? 'VERIFIED'
                                : h.riskTag === 'RISK'
                                  ? 'HIGH RISK'
                                  : 'LONG-TAIL'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.muted}>{h.name}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.holdingVal}>
                        ${h.valueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </Text>
                      {h.priceChange24hPct !== null ? (
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: h.priceChange24hPct >= 0 ? theme.emerald : theme.red,
                          }}
                        >
                          {h.priceChange24hPct >= 0 ? '+' : ''}
                          {h.priceChange24hPct.toFixed(2)}%
                        </Text>
                      ) : null}
                    </View>
                </Pressable>
              ))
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
  walletSearchRow: { flexDirection: 'row', gap: 8 },
  walletInput: {
    flex: 1,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: theme.text,
    fontSize: 13,
  },
  walletGoBtn: {
    backgroundColor: theme.emerald,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#06100C', fontWeight: '800', fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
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
  bigBalance: { color: theme.text, fontSize: 30, fontWeight: '800' },
  pnlRow: { flexDirection: 'row', justifyContent: 'space-between' },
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
