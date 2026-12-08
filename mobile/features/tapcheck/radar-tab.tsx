import * as Haptics from 'expo-haptics'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { theme } from '@/constants/theme'
import { Pill } from '@/components/ui/pill'
import { BellRing, Radar, Trash2 } from 'lucide-react-native'
import {
  runRadarCheck,
  type RadarCheckResult,
  type RadarRule,
} from '@/services/tapcheck-api'
import {
  clearAlertLog,
  ensureRadarNotificationPermission,
  loadAlertLog,
  notifyRadarTriggers,
  type RadarAlertLogEntry,
} from '@/services/radar-notifications'
import { registerRadarBackgroundTask } from '@/services/radar-task'

interface RadarTabProps {
  rules: RadarRule[]
  hasSgt: boolean
  refreshNonce: number
  onRemoveRule: (ruleId: string) => Promise<void>
}

export function RadarTab({ rules, hasSgt, refreshNonce, onRemoveRule }: RadarTabProps) {
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, RadarCheckResult>>({})
  const [lastChecked, setLastChecked] = useState<string | null>(null)
  const [alertLog, setAlertLog] = useState<RadarAlertLogEntry[]>([])
  const [autoCheckOn, setAutoCheckOn] = useState(false)

  const handleScanNow = useCallback(async () => {
    if (rules.length === 0) return
    setChecking(true)
    setError(null)
    try {
      const res = await runRadarCheck(rules)
      const map: Record<string, RadarCheckResult> = {}
      let anyTriggered = false
      for (const item of res.results) {
        map[item.ruleId] = item
        if (item.triggered) anyTriggered = true
      }
      setResults(map)
      setLastChecked(res.checkedAt)
      if (anyTriggered) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        // Fire a local notification + append to the on-device alert log
        // (30-minute cooldown per rule, so a stuck rule can't spam the user).
        await notifyRadarTriggers(res.results)
        setAlertLog(await loadAlertLog())
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Radar check failed')
    } finally {
      setChecking(false)
    }
  }, [rules])

  useEffect(() => {
    if (refreshNonce > 0 && rules.length > 0) {
      void handleScanNow()
    }
  }, [handleScanNow, refreshNonce, rules.length])

  useEffect(() => {
    void (async () => {
      setAlertLog(await loadAlertLog())
      setAutoCheckOn(await registerRadarBackgroundTask())
    })()
  }, [])

  const handleEnableAlerts = useCallback(async () => {
    const granted = await ensureRadarNotificationPermission()
    if (granted) await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    setAutoCheckOn(await registerRadarBackgroundTask())
  }, [])

  const handleClearLog = useCallback(async () => {
    await clearAlertLog()
    setAlertLog([])
  }, [])

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={checking}
          onRefresh={() => void handleScanNow()}
          tintColor={theme.emerald}
        />
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroGlow} pointerEvents="none" />
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroKicker}>LIVE WATCHERS</Text>
            <Text style={styles.heroTitle}>
              {rules.length}
              <Text style={styles.heroTitleMuted}> / {hasSgt ? '∞' : '5'}</Text>
            </Text>
          </View>
          <Pill label={hasSgt ? 'SGT VERIFIED' : 'STANDARD'} tone={hasSgt ? 'emerald' : 'neutral'} />
        </View>
        <Text style={styles.heroSub}>
          {hasSgt
            ? 'Seeker Genesis Token verified — unlimited watchers'
            : 'Standard tier · up to 5 watchers, SGT unlocks unlimited'}
        </Text>

        <View style={styles.statusRow}>
          <View
            style={[styles.statusDot, { backgroundColor: autoCheckOn ? theme.emerald : theme.amber }]}
          />
          <Text style={styles.statusText}>
            {autoCheckOn
              ? 'Auto-check on · every ~15 min in the background'
              : 'Auto-check off · notification permission not granted'}
          </Text>
        </View>

        {!autoCheckOn ? (
          <Pressable
            style={styles.enableBtn}
            accessibilityRole="button"
            accessibilityLabel="Enable radar notifications"
            onPress={() => void handleEnableAlerts()}
          >
            <BellRing size={13} color={theme.emerald} strokeWidth={2.4} />
            <Text style={styles.enableBtnText}>Enable radar notifications</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        style={[styles.scanBtn, rules.length === 0 && { opacity: 0.45 }]}
        disabled={checking || rules.length === 0}
        onPress={() => void handleScanNow()}
        accessibilityRole="button"
        accessibilityLabel="Run live radar check now"
      >
        {checking ? (
          <ActivityIndicator color={theme.inkOnAccent} />
        ) : (
          <>
            <Radar size={15} color={theme.inkOnAccent} strokeWidth={2.6} />
            <Text style={styles.scanBtnText}>Run live check</Text>
          </>
        )}
      </Pressable>

      {lastChecked ? (
        <Text style={styles.muted}>Last checked {new Date(lastChecked).toLocaleTimeString()}</Text>
      ) : null}

      {error ? (
        <View style={[styles.card, { borderColor: theme.red }]}>
          <Text style={{ color: theme.red, fontWeight: '700' }}>{error}</Text>
        </View>
      ) : null}

      {rules.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Radar size={20} color={theme.emerald} strokeWidth={2.2} />
          </View>
          <Text style={styles.emptyTitle}>No active watchers yet</Text>
          <Text style={styles.emptyBody}>
            Inspect any token on the Check tab, then tap “Watch LP alert” or “Alert ≤ 0.5% spread”
            to arm a watcher here.
          </Text>
        </View>
      ) : (
        rules.map((rule) => {
          const check = results[rule.id]
          const triggered = check?.triggered ?? false
          const label =
            rule.type === 'LP_DROP_PCT'
              ? 'LP drop'
              : rule.type === 'RWA_SPREAD_BELOW'
                ? 'RWA spread'
                : rule.type === 'PRICE_BELOW'
                  ? 'Dip'
                  : rule.type === 'PRICE_ABOVE'
                    ? 'Pump'
                    : 'Rule'
          // Price rules store an absolute target, so the number belongs in the
          // status message, not the pill; percent rules read fine inline.
          const pillText =
            rule.type === 'LP_DROP_PCT'
              ? `LP ${rule.threshold}%`
              : rule.type === 'RWA_SPREAD_BELOW'
                ? `spread ≤ ${rule.threshold}%`
                : label
          return (
            <View
              key={rule.id}
              style={[
                styles.card,
                triggered && { borderColor: theme.amberBorder, backgroundColor: theme.amberBg },
              ]}
            >
              <View style={styles.ruleTop}>
                <View style={styles.ruleLeft}>
                  <Text style={styles.symbol}>{rule.symbol}</Text>
                  <Pill label={pillText} tone={triggered ? 'amber' : 'neutral'} />
                </View>
                <Pressable
                  onPress={() => void onRemoveRule(rule.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${rule.symbol} watcher`}
                  style={styles.removeBtn}
                >
                  <Trash2 size={13} color={theme.textDisabled} strokeWidth={2.4} />
                </Pressable>
              </View>
              {check ? (
                <View style={styles.ruleStatusRow}>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: triggered ? theme.amber : theme.emerald },
                    ]}
                  />
                  <Text
                    style={[
                      styles.ruleStatus,
                      { color: triggered ? theme.amber : theme.emerald },
                    ]}
                  >
                    {check.message}
                  </Text>
                </View>
              ) : (
                <Text style={styles.ruleIdle}>Waiting for first check</Text>
              )}
            </View>
          )
        })
      )}

      {alertLog.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.ruleTop}>
            <Text style={styles.emptyTitle}>Alert log ({alertLog.length})</Text>
            <Pressable
              onPress={() => void handleClearLog()}
              accessibilityRole="button"
              accessibilityLabel="Clear the radar alert log"
            >
              <Text style={styles.removeText}>Clear</Text>
            </Pressable>
          </View>
          {alertLog.slice(0, 6).map((entry) => (
            <View key={`${entry.ruleId}-${entry.firedAt}`} style={styles.logRow}>
              <Text style={styles.logSymbol}>{entry.symbol}</Text>
              <Text style={styles.logMsg} numberOfLines={2}>
                {entry.message}
              </Text>
              <Text style={styles.logTime}>
                {new Date(entry.firedAt).toLocaleTimeString()}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.attribution}>Data powered by CoinGecko API</Text>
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
  },
  heroGlow: {
    position: 'absolute',
    top: -80,
    left: -40,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(61,220,151,0.10)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  heroKicker: { color: theme.emerald, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.4 },
  heroTitle: {
    color: theme.text,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -1.2,
    marginTop: 2,
  },
  heroTitleMuted: { color: theme.textDisabled, fontSize: 16, fontWeight: '800' },
  heroSub: { color: theme.textMuted, fontSize: 11.5, marginTop: 2, lineHeight: 16 },
  ruleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  removeBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.bgSoft,
  },
  ruleStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  ruleStatus: { fontSize: 12, fontWeight: '700', flex: 1 },
  ruleIdle: { color: theme.textDisabled, fontSize: 11.5, fontWeight: '600' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: theme.text, fontSize: 18, fontWeight: '800' },
  muted: { color: theme.textMuted, fontSize: 12 },
  scanBtn: {
    flexDirection: 'row',
    gap: 7,
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnText: { color: '#06100C', fontWeight: '800', fontSize: 14 },
  card: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  emptyTitle: { color: theme.text, fontSize: 15, fontWeight: '800' },
  emptyCard: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.emeraldBg,
    borderWidth: 1,
    borderColor: theme.emeraldBorder,
  },
  emptyBody: {
    color: theme.textMuted,
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
  },
  ruleTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  symbol: { color: theme.text, fontSize: 16, fontWeight: '800' },
  removeText: { color: theme.red, fontSize: 12, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 2 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { color: theme.textMuted, fontSize: 11.5, fontWeight: '600', flex: 1 },
  enableBtn: {
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.emerald,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  enableBtnText: { color: theme.emerald, fontWeight: '800', fontSize: 12.5 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 7 },
  logSymbol: { color: theme.text, fontSize: 12, fontWeight: '800', width: 64 },
  logMsg: { color: theme.textMuted, fontSize: 11, flex: 1, lineHeight: 15 },
  logTime: { color: theme.textMuted, fontSize: 10, fontWeight: '600' },
  attribution: { color: theme.textMuted, fontSize: 11, textAlign: 'center', fontWeight: '600' },
})
