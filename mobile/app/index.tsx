import * as Linking from 'expo-linking'
import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { theme } from '@/constants/theme'
import { CheckTab } from '@/features/tapcheck/check-tab'
import { RadarTab } from '@/features/tapcheck/radar-tab'
import { WalletTab } from '@/features/tapcheck/wallet-tab'
import {
  extractClipboardSolanaCandidate,
  type RadarRule,
} from '@/services/tapcheck-api'
import { loadRadarRules, saveRadarRules } from '@/services/watchlist-store'
import { ensureRadarNotificationPermission } from '@/services/radar-notifications'
import { registerRadarBackgroundTask } from '@/services/radar-task'

type TabKey = 'check' | 'wallet' | 'radar'

export default function HomeScreen() {
  const [tab, setTab] = useState<TabKey>('check')
  const [externalQuery, setExternalQuery] = useState<string | null>(null)
  const [inspectedWallet, setInspectedWallet] = useState<string | null>(null)
  const [homeNonce, setHomeNonce] = useState(0)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [rules, setRules] = useState<RadarRule[]>([])
  const [hasSgt, setHasSgt] = useState(false)

  useEffect(() => {
    void loadRadarRules().then(setRules)
    // Keep the 15-minute OS check alive while the user has watch rules.
    void registerRadarBackgroundTask()
  }, [])

  // Handle Android deep-link / incoming URL with a Solana token address
  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return
      const candidate = extractClipboardSolanaCandidate(url)
      if (candidate) {
        setExternalQuery(candidate)
        setTab('check')
      }
    }
    void Linking.getInitialURL().then(handleUrl)
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url))
    return () => sub.remove()
  }, [])

  const goHome = useCallback(() => {
    setExternalQuery(null)
    setInspectedWallet(null)
    setTab('check')
    setHomeNonce((n) => n + 1)
  }, [])

  const triggerRefresh = useCallback(() => {
    setRefreshNonce((n) => n + 1)
  }, [])

  const handleAddRule = useCallback(
    async (rule: RadarRule) => {
      const limit = hasSgt ? 25 : 5
      const next = [rule, ...rules.filter((r) => r.id !== rule.id)].slice(0, limit)
      setRules(next)
      await saveRadarRules(next)
      // Ask for notification permission the first time a rule is armed, so the
      // background check can actually reach the user.
      void ensureRadarNotificationPermission()
    },
    [hasSgt, rules],
  )

  const handleRemoveRule = useCallback(
    async (ruleId: string) => {
      const next = rules.filter((r) => r.id !== ruleId)
      setRules(next)
      await saveRadarRules(next)
    },
    [rules],
  )

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={goHome} hitSlop={8}>
          <Text style={styles.brand}>
            <Text style={{ color: theme.emerald }}>Tap</Text>Check
          </Text>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable style={styles.headerBtn} onPress={goHome}>
            <Text style={styles.headerBtnText}>Home</Text>
          </Pressable>
          <Pressable style={[styles.headerBtn, styles.refreshBtn]} onPress={triggerRefresh}>
            <Text style={[styles.headerBtnText, { color: theme.emerald }]}>↻ Refresh</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.content}>
        {tab === 'check' ? (
          <CheckTab
            externalQuery={externalQuery}
            homeNonce={homeNonce}
            refreshNonce={refreshNonce}
            onConsumeExternalQuery={() => setExternalQuery(null)}
            onAddRadarRule={handleAddRule}
            onInspectWallet={(walletAddr) => {
              setInspectedWallet(walletAddr)
              setTab('wallet')
            }}
          />
        ) : null}
        {tab === 'wallet' ? (
          <WalletTab
            inspectedWallet={inspectedWallet}
            refreshNonce={refreshNonce}
            onClearInspectedWallet={() => setInspectedWallet(null)}
            onSelectToken={(addr) => {
              setExternalQuery(addr)
              setTab('check')
            }}
            onSgtStatusChange={setHasSgt}
          />
        ) : null}
        {tab === 'radar' ? (
          <RadarTab
            rules={rules}
            hasSgt={hasSgt}
            refreshNonce={refreshNonce}
            onRemoveRule={handleRemoveRule}
          />
        ) : null}
      </View>

      <View style={styles.tabBar}>
        {(['check', 'wallet', 'radar'] as const).map((key) => {
          const active = tab === key
          const label =
            key === 'check'
              ? 'Home / Check'
              : key === 'wallet'
                ? 'Wallet'
                : `Radar (${rules.length})`
          return (
            <Pressable
              key={key}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => {
                if (key === 'check' && tab === 'check') {
                  goHome()
                } else {
                  setTab(key)
                }
              }}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  brand: { color: theme.text, fontSize: 20, fontWeight: '900', letterSpacing: 0.3 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  refreshBtn: {
    borderColor: theme.emerald,
    backgroundColor: theme.emeraldBg,
  },
  headerBtnText: { color: theme.text, fontSize: 12, fontWeight: '700' },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: theme.border,
    backgroundColor: theme.surface,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: theme.emeraldBg,
  },
  tabText: { color: theme.textMuted, fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: theme.emerald },
})
