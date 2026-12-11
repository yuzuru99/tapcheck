import { useLocalSearchParams, useRouter } from 'expo-router'
import { GitCompare } from 'lucide-react-native'
import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Pill } from '@/components/ui/pill'
import { PageHeading, workspaceStyles } from '@/components/ui/workspace-ui'
import { radius, space, theme, type as typeScale, type Tone } from '@/constants/theme'
import { buildComparison, type CompareResult } from '@/services/compare'
import { loadRecentChecked, type RecentCheckedToken } from '@/services/history-store'
import { reportError } from '@/services/telemetry'
import { inspectToken, type InspectResponse } from '@/services/tapcheck-api'

function verdictTone(verdict: string): Tone {
  switch (verdict) {
    case 'LOW_RISK':
    case 'ISSUER_MANAGED':
      return 'emerald'
    case 'MODERATE_RISK':
      return 'amber'
    case 'HIGH_RISK':
      return 'red'
    default:
      return 'neutral'
  }
}

export default function CompareScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ a?: string; b?: string }>()
  const initialLeft = typeof params.a === 'string' && params.a.length > 0 ? params.a : null
  const initialRight = typeof params.b === 'string' && params.b.length > 0 ? params.b : null
  const hasInitialPair = Boolean(initialLeft && initialRight && initialLeft !== initialRight)

  const [recent, setRecent] = useState<RecentCheckedToken[]>([])
  const [leftAddress, setLeftAddress] = useState<string | null>(initialLeft)
  const [rightAddress, setRightAddress] = useState<string | null>(initialRight)
  const [result, setResult] = useState<CompareResult | null>(null)
  const [loading, setLoading] = useState(hasInitialPair)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadRecentChecked().then(setRecent)
  }, [])

  const run = useCallback(async (left: string, right: string) => {
    setLoading(true)
    setError(null)
    try {
      const [l, r] = await Promise.all([inspectToken(left), inspectToken(right)])
      setResult(buildComparison(l as InspectResponse, r as InspectResponse))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not compare these tokens')
      reportError('compare_failed', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!initialLeft || !initialRight || initialLeft === initialRight) return
    let alive = true
    Promise.all([inspectToken(initialLeft), inspectToken(initialRight)])
      .then(([l, r]) => {
        if (!alive) return
        setResult(buildComparison(l as InspectResponse, r as InspectResponse))
      })
      .catch((err) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : 'Could not compare these tokens')
        reportError('compare_failed', err)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [initialLeft, initialRight])

  const pick = (address: string) => {
    if (!leftAddress) {
      setLeftAddress(address)
      if (rightAddress && rightAddress !== address) {
        void run(address, rightAddress)
      }
      return
    }
    if (address === leftAddress) {
      setLeftAddress(rightAddress)
      setRightAddress(null)
      setResult(null)
      return
    }
    setRightAddress(address)
    void run(leftAddress, address)
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={workspaceStyles.scroll}>
        <PageHeading
          eyebrow="Research"
          title="Compare assets"
          onBack={() => router.back()}
          description="Review two checked assets side by side."
          icon={<GitCompare size={20} color={theme.accent} />}
        />
        <View style={workspaceStyles.panel}>
          <Text style={styles.hint}>
            {leftAddress
              ? rightAddress
                ? 'Comparing two tokens'
                : 'Pick the second token'
              : 'Pick two tokens from your history'}
          </Text>

          <View style={styles.chipWrap}>
            {recent.length === 0 ? (
              <Text style={styles.empty}>Check a few tokens first — comparisons are built from your history.</Text>
            ) : (
              recent.map((entry) => {
                const selected = entry.address === leftAddress || entry.address === rightAddress
                return (
                  <Pressable
                    key={entry.address}
                    testID={`compare-chip-${entry.symbol}`}
                    style={[styles.chip, selected && styles.chipActive]}
                    onPress={() => pick(entry.address)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Select ${entry.symbol} for comparison`}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{entry.symbol}</Text>
                  </Pressable>
                )
              })
            )}
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={theme.emerald} />
            <Text style={styles.muted}>Inspecting both tokens…</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={[styles.errorTitle, { color: theme.red }]}>Compare failed</Text>
            <Text style={styles.muted}>{error}</Text>
          </View>
        ) : null}

        {result ? (
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <View style={styles.headerSide}>
                <Text style={styles.symbol}>{result.leftSymbol}</Text>
                <Pill label={`${result.leftScore}/100`} tone={verdictTone(result.leftVerdict)} />
              </View>
              <GitCompare size={14} color={theme.textMuted} strokeWidth={2.4} />
              <View style={[styles.headerSide, { justifyContent: 'flex-end' }]}>
                <Text style={styles.symbol}>{result.rightSymbol}</Text>
                <Pill label={`${result.rightScore}/100`} tone={verdictTone(result.rightVerdict)} />
              </View>
            </View>

            {result.rows.map((row) => (
              <View key={row.label} style={styles.row}>
                <Text style={[styles.value, row.winner === 'left' && styles.winValue]} numberOfLines={1}>
                  {row.left}
                </Text>
                <Text style={styles.label} numberOfLines={1}>
                  {row.label}
                </Text>
                <Text
                  style={[styles.value, styles.valueRight, row.winner === 'right' && styles.winValue]}
                  numberOfLines={1}
                >
                  {row.right}
                </Text>
              </View>
            ))}
            <Text style={styles.footnote}>
              Green marks the better side. Market data by CoinGecko; scores are heuristics, not advice.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  topTitle: { color: theme.text, fontSize: typeScale.title, fontWeight: '800' },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm },
  hint: { color: theme.textMuted, fontSize: 11.5 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surface,
  },
  chipActive: { borderColor: theme.emerald, backgroundColor: 'rgba(20, 241, 149, 0.12)' },
  chipText: { color: theme.textMuted, fontSize: 11.5, fontWeight: '700' },
  chipTextActive: { color: theme.emerald },
  loadingBox: { alignItems: 'center', gap: 6, paddingVertical: space.lg },
  errorBox: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  errorTitle: { fontSize: 12, fontWeight: '800' },
  muted: { color: theme.textMuted, fontSize: 11.5, textAlign: 'center' },
  empty: { color: theme.textMuted, fontSize: 12, paddingVertical: space.sm },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 6,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  symbol: { color: theme.text, fontSize: 13, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, gap: 6 },
  value: { flex: 1, color: theme.text, fontSize: 11.5, fontWeight: '700' },
  valueRight: { textAlign: 'right' },
  winValue: { color: theme.emerald },
  label: { color: theme.textMuted, fontSize: 10, fontWeight: '600', width: 108, textAlign: 'center' },
  footnote: { color: theme.textMuted, fontSize: 9.5, marginTop: 6, textAlign: 'center' },
})
