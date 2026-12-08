import { useRouter } from 'expo-router'
import { ChevronLeft, GitCompare, History, Trash2 } from 'lucide-react-native'
import React, { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Pill } from '@/components/ui/pill'
import { radius, space, theme, type as typeScale, type Tone } from '@/constants/theme'
import { t, useLang, verdictText } from '@/services/i18n'
import {
  clearRecentChecked,
  formatRelativeTime,
  loadRecentChecked,
  type RecentCheckedToken,
} from '@/services/history-store'

function verdictTone(verdict: RecentCheckedToken['verdict']): Tone {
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

function verdictLabel(verdict: RecentCheckedToken['verdict']): string {
  return verdictText(verdict)
}

export default function HistoryScreen() {
  const router = useRouter()
  useLang() // re-render labels when the language changes
  const [entries, setEntries] = useState<RecentCheckedToken[]>([])
  const [loaded, setLoaded] = useState(false)

  // Reload every time the screen is focused so a fresh check shows up.
  useFocusEffect(
    useCallback(() => {
      let alive = true
      void loadRecentChecked().then((list) => {
        if (!alive) return
        setEntries(list)
        setLoaded(true)
      })
      return () => {
        alive = false
      }
    }, []),
  )

  const handleClear = useCallback(async () => {
    await clearRecentChecked()
    setEntries([])
  }, [])

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.iconBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={16} color={theme.text} strokeWidth={2.6} />
        </Pressable>
        <Text style={styles.topTitle}>{t('history.title')}</Text>
        <Pressable
          style={styles.iconBtn}
          onPress={() => void handleClear()}
          disabled={entries.length === 0}
          accessibilityRole="button"
          accessibilityLabel={t('history.clear')}
        >
          <Trash2
            size={15}
            color={entries.length === 0 ? theme.textMuted : theme.red}
            strokeWidth={2.4}
          />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <History size={16} color={theme.emerald} strokeWidth={2.4} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.introTitle}>{t('history.title')}</Text>
            <Text style={styles.introBody}>{t('history.intro')}</Text>
          </View>
        </View>

        {entries.length >= 2 ? (
          <Pressable
            style={styles.compareBtn}
            accessibilityRole="button"
            accessibilityLabel="Compare the two most recent checks"
            onPress={() =>
              router.push({
                pathname: '/compare',
                params: { a: entries[0].address, b: entries[1].address },
              })
            }
          >
            <GitCompare size={14} color={theme.emerald} strokeWidth={2.4} />
            <Text style={styles.compareText}>
              Compare {entries[0].symbol} vs {entries[1].symbol}
            </Text>
          </Pressable>
        ) : null}

        {!loaded ? (
          <Text style={styles.empty}>Loading…</Text>
        ) : entries.length === 0 ? (
          <Text style={styles.empty}>{t('history.empty')}</Text>
        ) : (
          entries.map((entry) => (
            <Pressable
              key={entry.address}
              testID={`history-row-${entry.symbol}`}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`Re-check ${entry.symbol}`}
              onPress={() =>
                router.push({ pathname: '/', params: { q: entry.address, t: String(Date.now()) } })
              }
            >
              <View style={styles.rowTop}>
                <Text style={styles.symbol}>{entry.symbol}</Text>
                <Pill label={verdictLabel(entry.verdict)} tone={verdictTone(entry.verdict)} />
              </View>
              <Text style={styles.name} numberOfLines={1}>
                {entry.name ?? entry.address}
              </Text>
              <View style={styles.rowMeta}>
                <Text style={styles.metaText}>{t('history.score')} {entry.score}/100</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>{formatRelativeTime(entry.checkedAt)}</Text>
                {entry.priceUsd !== null && entry.priceUsd !== undefined ? (
                  <>
                    <Text style={styles.metaDot}>·</Text>
                    <Text style={styles.metaText}>${entry.priceUsd.toPrecision(3)}</Text>
                  </>
                ) : null}
              </View>
            </Pressable>
          ))
        )}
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
  intro: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.lg,
    padding: space.md,
  },
  introIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20, 241, 149, 0.12)',
  },
  introTitle: { color: theme.text, fontSize: 13, fontWeight: '800' },
  introBody: { color: theme.textMuted, fontSize: 11, lineHeight: 15 },
  compareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(20, 241, 149, 0.10)',
    borderWidth: 1,
    borderColor: theme.emerald,
    borderRadius: radius.lg,
    paddingVertical: 10,
    paddingHorizontal: space.md,
  },
  compareText: { color: theme.emerald, fontSize: 12, fontWeight: '800' },
  empty: { color: theme.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: space.xl },
  row: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  symbol: { color: theme.text, fontSize: 14, fontWeight: '800' },
  name: { color: theme.textMuted, fontSize: 11.5 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  metaText: { color: theme.textMuted, fontSize: 11, fontWeight: '600' },
  metaDot: { color: theme.textMuted, fontSize: 11 },
})
