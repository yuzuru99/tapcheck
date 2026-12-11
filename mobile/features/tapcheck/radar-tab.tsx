import * as Haptics from 'expo-haptics'
import { ArrowUpRight, BellRing, Radar, Trash2 } from 'lucide-react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Pill } from '@/components/ui/pill'
import { Segmented } from '@/components/ui/segmented'
import { PageHeading, SectionHeading, WorkspaceButton, workspaceStyles } from '@/components/ui/workspace-ui'
import { theme } from '@/constants/theme'
import { runRadarCheck, type RadarCheckResult, type RadarRule } from '@/services/tapcheck-api'
import {
  clearAlertLog,
  ensureRadarNotificationPermission,
  hasRadarNotificationPermission,
  loadAlertLog,
  notifyRadarTriggers,
  syncDeliveredRadarAlerts,
  type RadarAlertLogEntry,
} from '@/services/radar-notifications'
import { startRadarSweep } from '@/services/radar-task'
import { isRadarPushConfigured, type PushSyncResult } from '@/services/push-register'

interface RadarTabProps {
  rules: RadarRule[]
  hasSgt: boolean
  refreshNonce: number
  onRemoveRule: (ruleId: string) => Promise<void>
  onFindAsset: () => void
  pushResult: PushSyncResult | null
  onRefreshPush: () => Promise<void>
}

type RadarView = 'watchlist' | 'activity'

function ruleLabel(rule: RadarRule): string {
  switch (rule.type) {
    case 'LP_DROP_PCT':
      return `Liquidity drop: ${rule.threshold}%`
    case 'RWA_SPREAD_BELOW':
      return `Spread at or below ${rule.threshold}%`
    case 'PRICE_BELOW':
      return 'Price dip'
    case 'PRICE_ABOVE':
      return 'Price rise'
    default:
      return 'Watch rule'
  }
}

function pushDeliveryText(ruleCount: number, result: PushSyncResult | null): string {
  if (!isRadarPushConfigured()) return 'Closed-app push alerts are unavailable in this build.'
  if (ruleCount === 0) return 'Add a watcher to register for closed-app alerts.'
  if (!result) return 'Checking closed-app push registration...'
  if (result.ok)
    return result.registered
      ? 'Registered for closed-app alerts. Delivery requires the server schedule.'
      : 'No watchers are registered for closed-app alerts.'
  if (result.reason === 'no_permission') return 'Allow device notifications to register for closed-app alerts.'
  if (result.reason === 'server_unavailable') return 'The server is not ready for closed-app alerts.'
  return 'Could not register for closed-app alerts. Retry when connected.'
}

export function RadarTab({
  rules,
  hasSgt,
  refreshNonce,
  onRemoveRule,
  onFindAsset,
  pushResult,
  onRefreshPush,
}: RadarTabProps) {
  const [view, setView] = useState<RadarView>('watchlist')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, RadarCheckResult>>({})
  const [lastChecked, setLastChecked] = useState<string | null>(null)
  const [alertLog, setAlertLog] = useState<RadarAlertLogEntry[]>([])
  const [foregroundChecksOn, setForegroundChecksOn] = useState(false)
  const [notificationState, setNotificationState] = useState<'unknown' | 'allowed' | 'off' | 'error'>('unknown')
  const [requestingPermission, setRequestingPermission] = useState(false)
  const onWeb = Platform.OS === 'web'
  const limit = hasSgt ? 25 : 5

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

  // Scan once per header refresh, not again every time a rule is added or removed.
  const handledRefresh = useRef(refreshNonce)
  useEffect(() => {
    if (refreshNonce === handledRefresh.current) return
    handledRefresh.current = refreshNonce
    if (rules.length > 0) void handleScanNow()
  }, [handleScanNow, refreshNonce, rules.length])

  useEffect(() => {
    void (async () => {
      await syncDeliveredRadarAlerts()
      setAlertLog(await loadAlertLog())
      setForegroundChecksOn(await startRadarSweep())
    })()
    void hasRadarNotificationPermission().then(
      (granted) => setNotificationState(granted ? 'allowed' : 'off'),
      () => setNotificationState('error'),
    )
  }, [])

  const handleEnableAlerts = useCallback(async () => {
    setRequestingPermission(true)
    try {
      const granted = await ensureRadarNotificationPermission()
      setNotificationState(granted ? 'allowed' : 'off')
      if (granted) await onRefreshPush()
    } catch {
      setNotificationState('error')
    } finally {
      setRequestingPermission(false)
    }
  }, [onRefreshPush])

  const handleClearLog = useCallback(async () => {
    await clearAlertLog()
    setAlertLog([])
  }, [])

  return (
    <ScrollView
      contentContainerStyle={workspaceStyles.scroll}
      refreshControl={
        <RefreshControl refreshing={checking} onRefresh={() => void handleScanNow()} tintColor={theme.accent} />
      }
    >
      <PageHeading
        eyebrow="Monitoring"
        title="Radar"
        description="Track price moves, liquidity drops, and RWA spreads."
        icon={<Radar size={21} color={theme.accent} />}
      />
      <View style={workspaceStyles.panel}>
        <SectionHeading
          title={`${rules.length} of ${limit} watchers`}
          action={<Pill label={hasSgt ? 'SGT' : 'Standard'} tone={hasSgt ? 'emerald' : 'neutral'} />}
        />
        <View style={styles.usage} accessible={false}>
          <View style={[styles.usageFill, { width: `${Math.min(100, (rules.length / limit) * 100)}%` }]} />
        </View>
        <WorkspaceButton
          label={checking ? 'Checking watchers...' : 'Run live check'}
          accessibilityLabel="Run live radar check now"
          disabled={checking || rules.length === 0}
          onPress={() => void handleScanNow()}
        />
        {lastChecked ? (
          <Text style={workspaceStyles.body}>Last checked {new Date(lastChecked).toLocaleTimeString()}</Text>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>

      <Segmented<RadarView>
        items={[
          { key: 'watchlist', label: 'Watchlist' },
          { key: 'activity', label: 'Alert activity' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'watchlist' ? (
        rules.length === 0 ? (
          <View style={workspaceStyles.panel}>
            <SectionHeading
              title="No watchers yet"
              detail="Scan an asset in Check, then add a price, liquidity, or spread alert from its report."
            />
            <WorkspaceButton
              label="Find an asset"
              quiet
              onPress={onFindAsset}
              icon={<ArrowUpRight size={17} color={theme.accent} />}
            />
          </View>
        ) : (
          rules.map((rule) => {
            const check = results[rule.id]
            return (
              <View key={rule.id} style={[workspaceStyles.panel, check?.triggered && styles.triggered]}>
                <SectionHeading
                  title={rule.symbol}
                  detail={ruleLabel(rule)}
                  action={
                    <Pressable
                      style={styles.iconButton}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${rule.symbol} watcher`}
                      onPress={() => void onRemoveRule(rule.id)}
                    >
                      <Trash2 size={16} color={theme.textMuted} />
                    </Pressable>
                  }
                />
                <Text style={check?.triggered ? styles.alert : workspaceStyles.body}>
                  {check?.message ?? 'Waiting for first check'}
                </Text>
              </View>
            )
          })
        )
      ) : (
        <View style={workspaceStyles.panel}>
          <SectionHeading
            title="Alert log"
            detail={alertLog.length === 0 ? 'Triggered alerts will appear here.' : undefined}
            action={
              alertLog.length > 0 ? (
                <Pressable
                  style={styles.iconButton}
                  accessibilityRole="button"
                  accessibilityLabel="Clear the radar alert log"
                  onPress={() => void handleClearLog()}
                >
                  <Trash2 size={16} color={theme.textMuted} />
                </Pressable>
              ) : null
            }
          />
          {alertLog.slice(0, 6).map((entry) => (
            <View key={`${entry.ruleId}-${entry.firedAt}`} style={styles.logRow}>
              <SectionHeading title={entry.symbol} detail={entry.message} />
              <Text style={workspaceStyles.body}>{new Date(entry.firedAt).toLocaleTimeString()}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={workspaceStyles.panel}>
        <SectionHeading
          title="Alert delivery"
          detail={
            foregroundChecksOn
              ? 'Automatic checks run only while TapCheck is active.'
              : 'Run checks manually in this preview.'
          }
        />
        <Text testID="radar-push-status" style={workspaceStyles.body} accessibilityLiveRegion="polite">
          {pushDeliveryText(rules.length, pushResult)}
        </Text>
        {rules.length > 0 &&
        pushResult &&
        !pushResult.ok &&
        pushResult.reason !== 'no_permission' &&
        isRadarPushConfigured() ? (
          <WorkspaceButton label="Retry push registration" quiet onPress={() => void onRefreshPush()} />
        ) : null}
        {!onWeb ? (
          <>
            <Text style={workspaceStyles.body}>
              {notificationState === 'allowed'
                ? 'Device notifications are allowed.'
                : notificationState === 'unknown'
                  ? 'Checking notification permission...'
                  : notificationState === 'error'
                    ? 'Could not check notification permission.'
                    : 'Device notifications are off. If no prompt appears, enable them in Android settings.'}
            </Text>
            {notificationState !== 'allowed' && notificationState !== 'unknown' ? (
              <WorkspaceButton
                label={requestingPermission ? 'Requesting permission...' : 'Enable notifications'}
                accessibilityLabel="Enable radar notifications"
                quiet
                disabled={requestingPermission}
                icon={<BellRing size={16} color={theme.accent} />}
                onPress={() => void handleEnableAlerts()}
              />
            ) : null}
          </>
        ) : null}
      </View>
      <Text style={[workspaceStyles.body, styles.attribution]}>Data powered by CoinGecko API</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  usage: { height: 5, borderRadius: 3, backgroundColor: theme.bgSoft, overflow: 'hidden' },
  usageFill: { height: '100%', backgroundColor: theme.accent, borderRadius: 3 },
  triggered: { borderColor: theme.amberBorder },
  alert: { color: theme.amber, fontSize: 13, lineHeight: 19 },
  error: { color: theme.red, fontSize: 13 },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: theme.bgSoft,
  },
  logRow: { borderTopColor: theme.borderSoft, borderTopWidth: 1, paddingTop: 10, gap: 3 },
  attribution: { textAlign: 'center', fontSize: 11 },
})
