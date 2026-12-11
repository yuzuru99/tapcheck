import * as Linking from 'expo-linking'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import {
  History as HistoryIcon,
  Settings as SettingsIcon,
  RefreshCw,
  ShieldCheck,
  Wallet as WalletIcon,
  Radar as RadarIcon,
} from 'lucide-react-native'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { TapCheckMark } from '@/components/ui/tapcheck-mark'
import { theme } from '@/constants/theme'
import { IconButton } from '@/components/ui/icon-button'
import { CheckTab } from '@/features/tapcheck/check-tab'
import { RadarTab } from '@/features/tapcheck/radar-tab'
import { WalletTab } from '@/features/tapcheck/wallet-tab'
import { useRadarSgt } from '@/features/tapcheck/use-radar-sgt'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { extractClipboardSolanaCandidate, type RadarRule } from '@/services/tapcheck-api'
import { loadRadarRules, saveRadarRules } from '@/services/watchlist-store'
import { planRadarRuleAdd, type RadarRuleAddStatus } from '@/services/radar-rules'
import { t, useLang } from '@/services/i18n'
import { syncRadarPush, type PushSyncResult } from '@/services/push-register'
import { startRadarSweep } from '@/services/radar-task'

type TabKey = 'check' | 'wallet' | 'radar'

const tabEntrance = FadeInDown.duration(220).reduceMotion(ReduceMotion.System)

export default function HomeScreen() {
  const [tab, setTab] = useState<TabKey>('check')
  const [externalQuery, setExternalQuery] = useState<string | null>(null)
  const [inspectedWallet, setInspectedWallet] = useState<string | null>(null)
  const [homeNonce, setHomeNonce] = useState(0)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [rules, setRules] = useState<RadarRule[]>([])
  const latestRules = useRef(rules)
  const [rulesLoaded, setRulesLoaded] = useState(false)
  const [pushResult, setPushResult] = useState<PushSyncResult | null>(null)
  const pushRequest = useRef(0)
  const { account } = useSeekerWallet()
  const hasSgt = useRadarSgt(account?.address, refreshNonce)
  const router = useRouter()
  const { width } = useWindowDimensions()
  const compactHeader = width <= 350
  useLang() // re-render labels when the language changes
  // History screen re-runs a check by navigating back with ?q=<mint>&t=<nonce>.
  const routeParams = useLocalSearchParams<{ q?: string; t?: string }>()

  // Content shared from another app (Telegram "Share" -> TapCheck).
  // Reads from the root ShareIntentProvider in app/_layout.tsx so we don't mount
  // a second hook instance that races on ExpoShareIntentSingleton.intent.
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext()
  useEffect(() => {
    if (!hasShareIntent) return
    const shared = [shareIntent?.text, shareIntent?.webUrl]
      .filter((value): value is string => typeof value === 'string')
      .join(' ')
    const candidate = extractClipboardSolanaCandidate(shared)
    resetShareIntent()
    if (candidate) {
      queueMicrotask(() => {
        setExternalQuery(candidate)
        setInspectedWallet(null)
        setTab('check')
      })
    }
  }, [hasShareIntent, shareIntent, resetShareIntent])

  useEffect(() => {
    const q = typeof routeParams.q === 'string' ? routeParams.q : null
    if (!q || q.length === 0) return
    queueMicrotask(() => {
      setExternalQuery(q)
      setInspectedWallet(null)
      setTab('check')
    })
  }, [routeParams.q, routeParams.t])

  useEffect(() => {
    void loadRadarRules().then((saved) => {
      latestRules.current = saved
      setRules(saved)
      setRulesLoaded(true)
    })
    void startRadarSweep()
  }, [])

  const refreshPush = useCallback(async () => {
    if (!rulesLoaded) return
    const request = ++pushRequest.current
    setPushResult(null)
    const result = await syncRadarPush(rules)
    if (request === pushRequest.current) setPushResult(result)
  }, [rules, rulesLoaded])

  useEffect(() => {
    if (!rulesLoaded) return
    let active = true
    queueMicrotask(() => {
      if (active) void refreshPush()
    })
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPush()
    })
    return () => {
      active = false
      sub.remove()
      pushRequest.current += 1
    }
  }, [refreshPush, rulesLoaded])

  // Handle Android deep-link / incoming URL with a Solana token address
  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return
      const candidate = extractClipboardSolanaCandidate(url)
      if (candidate) {
        setExternalQuery(candidate)
        setInspectedWallet(null)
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
    async (rule: RadarRule): Promise<RadarRuleAddStatus> => {
      if (!rulesLoaded) return 'loading'
      const result = planRadarRuleAdd(latestRules.current, rule, hasSgt ? 25 : 5)
      if (result.status !== 'added') return result.status
      latestRules.current = result.rules
      setRules(result.rules)
      await saveRadarRules(result.rules)
      return 'added'
    },
    [hasSgt, rulesLoaded],
  )

  const handleRemoveRule = useCallback(async (ruleId: string) => {
    const next = latestRules.current.filter((r) => r.id !== ruleId)
    latestRules.current = next
    setRules(next)
    await saveRadarRules(next)
  }, [])

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={[styles.header, compactHeader && styles.headerCompact]}>
        <Pressable
          onPress={goHome}
          accessibilityRole="button"
          accessibilityLabel="TapCheck home"
          style={({ pressed }) => [
            styles.brandLockup,
            compactHeader && styles.brandLockupCompact,
            pressed && styles.pressed,
          ]}
        >
          <TapCheckMark size={compactHeader ? 24 : 32} />
          <Text style={[styles.brand, compactHeader && styles.brandCompact]} numberOfLines={1}>
            Tap<Text style={styles.brandAccent}>Check</Text>
          </Text>
        </Pressable>

        <View style={styles.headerActions}>
          <View style={[styles.netPill, styles.netPillMain]}>
            <View style={[styles.netDot, { backgroundColor: theme.emerald }]} />
            <Text style={styles.netText}>MAINNET</Text>
          </View>
          <Pressable
            testID="open-history"
            style={styles.headerBtn}
            onPress={() => router.push('/history')}
            accessibilityRole="button"
            accessibilityLabel="Check history"
          >
            <HistoryIcon size={15} color={theme.textMuted} strokeWidth={2.2} />
          </Pressable>
          <Pressable
            style={styles.headerBtn}
            onPress={triggerRefresh}
            accessibilityRole="button"
            accessibilityLabel="Refresh data"
          >
            <RefreshCw size={15} color={theme.textMuted} strokeWidth={2.2} />
          </Pressable>
          <Pressable
            style={styles.headerBtn}
            onPress={() => router.push('/about')}
            accessibilityRole="button"
            accessibilityLabel="Open TapCheck settings"
          >
            <SettingsIcon size={15} color={theme.textMuted} strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>

      <Animated.View key={tab} style={styles.content} entering={tabEntrance}>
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
          />
        ) : null}
        {tab === 'radar' ? (
          <RadarTab
            rules={rules}
            hasSgt={hasSgt}
            refreshNonce={refreshNonce}
            onRemoveRule={handleRemoveRule}
            onFindAsset={goHome}
            pushResult={pushResult}
            onRefreshPush={refreshPush}
          />
        ) : null}
      </Animated.View>

      <SafeAreaView style={styles.tabBar} edges={['bottom']}>
        {(
          [
            { key: 'check', label: t('tab.check'), Icon: ShieldCheck },
            { key: 'wallet', label: t('tab.wallet'), Icon: WalletIcon },
            { key: 'radar', label: t('tab.radar'), Icon: RadarIcon },
          ] as const
        ).map(({ key, label, Icon }) => {
          const active = tab === key
          return (
            <IconButton
              key={key}
              testID={`tab-${key}`}
              label={key === 'radar' && rules.length > 0 ? `${label} ${rules.length}` : label}
              active={active}
              accessibilityLabel={`${label} tab`}
              icon={<Icon size={19} color={active ? theme.accent : theme.textMuted} strokeWidth={2.2} />}
              onPress={() => {
                if (key === 'check' && tab === 'check') {
                  goHome()
                } else {
                  setTab(key)
                }
              }}
            />
          )
        })}
      </SafeAreaView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderSoft,
    backgroundColor: theme.bgSoft,
  },
  headerCompact: { paddingHorizontal: 8, gap: 4 },
  brandLockup: { flexDirection: 'row', alignItems: 'center', minHeight: 44, minWidth: 0, flexShrink: 1, gap: 7 },
  brand: { color: theme.text, fontSize: 20, fontWeight: '900', letterSpacing: -0.7, flexShrink: 1 },
  brandLockupCompact: { gap: 4 },
  brandCompact: { fontSize: 16 },
  brandAccent: { color: theme.accent },
  pressed: { opacity: 0.7 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  netPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  netPillMain: { backgroundColor: theme.emeraldBg, borderColor: theme.emeraldBorder },
  netPillDev: { backgroundColor: theme.amberBg, borderColor: theme.amberBorder },
  netDot: { width: 6, height: 6, borderRadius: 3 },
  netText: { color: theme.emerald, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  headerBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 10,
  },
  headerBtnText: { color: theme.text, fontSize: 12, fontWeight: '700' },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: theme.border,
    backgroundColor: theme.bgSoft,
    paddingHorizontal: 12,
    paddingTop: 5,
    paddingBottom: 5,
    gap: 6,
  },
})
