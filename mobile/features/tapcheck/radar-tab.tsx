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
import {
  runRadarCheck,
  type RadarCheckResult,
  type RadarRule,
} from '@/services/tapcheck-api'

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
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Active Watchers ({rules.length}/{hasSgt ? '∞' : '5'})</Text>
          <Text style={styles.muted}>
            {hasSgt
              ? 'Seeker Genesis Token Verified: Unlimited Watchers'
              : 'Standard Tier: Up to 5 watchers (SGT unlocks unlimited)'}
          </Text>
        </View>
      </View>

      <Pressable
        style={[styles.scanBtn, rules.length === 0 && { opacity: 0.5 }]}
        disabled={checking || rules.length === 0}
        onPress={() => void handleScanNow()}
      >
        {checking ? (
          <ActivityIndicator color="#06100C" />
        ) : (
          <Text style={styles.scanBtnText}>Run Live Radar Check Now</Text>
        )}
      </Pressable>

      {lastChecked ? (
        <Text style={styles.muted}>Last checked: {new Date(lastChecked).toLocaleTimeString()}</Text>
      ) : null}

      {error ? (
        <View style={[styles.card, { borderColor: theme.red }]}>
          <Text style={{ color: theme.red, fontWeight: '700' }}>{error}</Text>
        </View>
      ) : null}

      {rules.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.emptyTitle}>No active watchers yet</Text>
          <Text style={styles.muted}>
            Inspect any token on the Check tab and tap &ldquo;Watch LP Alert&rdquo; or &ldquo;Alert &lt;= 0.5%&rdquo; to add it here.
          </Text>
        </View>
      ) : (
        rules.map((rule) => {
          const check = results[rule.id]
          const triggered = check?.triggered ?? false
          return (
            <View
              key={rule.id}
              style={[
                styles.card,
                triggered && { borderColor: theme.amber, backgroundColor: theme.amberBg },
              ]}
            >
              <View style={styles.ruleTop}>
                <Text style={styles.symbol}>{rule.symbol}</Text>
                <Pressable onPress={() => void onRemoveRule(rule.id)}>
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
              <Text style={styles.muted}>
                Rule: {rule.type.replace(/_/g, ' ')} ({rule.threshold})
              </Text>
              {check ? (
                <Text style={{ color: triggered ? theme.amber : theme.emerald, fontWeight: '700', fontSize: 13 }}>
                  {check.message}
                </Text>
              ) : null}
            </View>
          )
        })
      )}

      <Text style={styles.attribution}>Data powered by CoinGecko API</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: theme.text, fontSize: 18, fontWeight: '800' },
  muted: { color: theme.textMuted, fontSize: 12 },
  scanBtn: {
    backgroundColor: theme.emerald,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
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
  emptyTitle: { color: theme.text, fontSize: 15, fontWeight: '700' },
  ruleTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  symbol: { color: theme.text, fontSize: 16, fontWeight: '800' },
  removeText: { color: theme.red, fontSize: 12, fontWeight: '700' },
  attribution: { color: theme.textMuted, fontSize: 11, textAlign: 'center', fontWeight: '600' },
})
