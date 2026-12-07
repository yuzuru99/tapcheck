import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Polyline } from 'react-native-svg'
import { radius, space, theme, type as typeScale, type Tone } from '@/constants/theme'
import { Pill } from '@/components/ui/pill'
import { ScoreRing } from '@/components/ui/score-ring'

interface TokenRowProps {
  symbol: string
  /** Secondary line: dex, holders, pool age… */
  meta?: string
  price?: string
  changePct?: number | null
  /** 0–100 TapCheck score. Omit to hide the ring. */
  score?: number | null
  tone?: Tone
  /** Optional badge text next to the symbol (e.g. "safe"). */
  badge?: string
  /** Optional list position, shown muted on the left. */
  rank?: number
  /** Normalised series for the mini chart (values are scaled internally). */
  spark?: number[]
  onPress: () => void
}

/** One list row: avatar, symbol + meta, sparkline, price/change, score ring. */
export function TokenRow({
  symbol,
  meta,
  price,
  changePct,
  score,
  tone = 'emerald',
  badge,
  rank,
  spark,
  onPress,
}: TokenRowProps) {
  const up = (changePct ?? 0) >= 0
  const initial = symbol.slice(0, 1).toUpperCase()
  const avatarFg =
    tone === 'purple'
      ? theme.purpleText
      : tone === 'emerald'
        ? theme.emerald
        : tone === 'amber'
          ? theme.amber
          : tone === 'red'
            ? theme.red
            : tone === 'blue'
              ? theme.blue
              : theme.text

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${symbol}${score != null ? `, risk score ${Math.round(score)} of 100` : ''}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.bgSoft }]}
    >
      {rank != null ? <Text style={styles.rank}>{rank}</Text> : null}

      <View style={[styles.avatar, tone === 'neutral' && { backgroundColor: theme.surfaceRaised }]}>
        <Text style={[styles.avatarText, { color: avatarFg }]}>
          {initial}
        </Text>
      </View>

      <View style={styles.mid}>
        <View style={styles.titleRow}>
          <Text style={styles.symbol} numberOfLines={1}>
            {symbol}
          </Text>
          {badge ? <Pill label={badge} tone={tone} /> : null}
        </View>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>

      {spark && spark.length > 1 ? <MiniSpark values={spark} up={up} /> : null}

      {price ? (
        <View style={styles.end}>
          <Text style={styles.price}>{price}</Text>
          {changePct != null ? (
            <Text style={[styles.change, { color: up ? theme.emerald : theme.red }]}>
              {up ? '▲' : '▼'} {Math.abs(changePct).toFixed(2)}%
            </Text>
          ) : null}
        </View>
      ) : null}

      {score != null ? <ScoreRing value={score} tone={tone} size={34} /> : null}
    </Pressable>
  )
}

function MiniSpark({ values, up }: { values: number[]; up: boolean }) {
  const width = 52
  const height = 24
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = values.length > 1 ? width / (values.length - 1) : width
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(height - ((v - min) / span) * height).toFixed(1)}`)
    .join(' ')
  return (
    <Svg width={width} height={height}>
      <Polyline
        points={points}
        fill="none"
        stroke={up ? theme.emerald : theme.red}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingVertical: space.lg,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.borderStrong,
  },
  avatarText: { fontSize: typeScale.body, fontWeight: '800' },
  mid: { flex: 1, minWidth: 0 },
  rank: {
    color: theme.textDisabled,
    fontSize: typeScale.micro,
    fontWeight: '800',
    width: 14,
    textAlign: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  symbol: { color: theme.text, fontSize: typeScale.label, fontWeight: '800', flexShrink: 1 },
  meta: { color: theme.textDisabled, fontSize: typeScale.micro, fontWeight: '600', marginTop: 3 },
  end: { alignItems: 'flex-end', gap: 4 },
  price: { color: theme.text, fontSize: typeScale.body, fontWeight: '800' },
  change: { fontSize: typeScale.micro, fontWeight: '800' },
})
