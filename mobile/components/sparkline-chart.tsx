import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { theme } from '@/constants/theme'

interface SparklinePoint {
  timestamp: number
  price: number
}

interface SparklineChartProps {
  points: SparklinePoint[]
  positive?: boolean
  /** Header label, e.g. "24H Price Trend" or "7D Price Trend". */
  label?: string
}

const MAX_BARS = 24

function sampleBars(points: SparklinePoint[], maxBars: number): SparklinePoint[] {
  if (points.length <= maxBars) return points
  const out: SparklinePoint[] = []
  const lastIdx = points.length - 1
  for (let i = 0; i < maxBars; i++) {
    const idx = Math.round((i / (maxBars - 1)) * lastIdx)
    out.push(points[idx])
  }
  return out
}

export function SparklineChart({ points, positive = true, label = '24H Price Trend' }: SparklineChartProps) {
  if (points.length < 2) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Price chart unavailable for this token</Text>
      </View>
    )
  }

  const prices = points.map((p) => p.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const span = max - min || 1
  const barColor = positive ? theme.emerald : theme.red
  const bars = sampleBars(points, MAX_BARS)

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.range}>
          L ${min.toPrecision(4)} • H ${max.toPrecision(4)}
        </Text>
      </View>
      <View style={styles.barsRow}>
        {bars.map((pt, idx) => {
          const ratio = (pt.price - min) / span
          const heightPct = Math.max(12, Math.round(ratio * 100))
          return (
            <View key={`${pt.timestamp}-${idx}`} style={styles.barWrap}>
              <View
                style={[
                  styles.bar,
                  {
                    height: `${heightPct}%`,
                    backgroundColor: barColor,
                    opacity: 0.35 + (idx / Math.max(1, bars.length - 1)) * 0.65,
                  },
                ]}
              />
            </View>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  label: {
    color: theme.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  range: {
    color: theme.textMuted,
    fontSize: 11,
  },
  barsRow: {
    height: 76,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
  },
  barWrap: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderRadius: 3,
  },
  emptyBox: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.textMuted,
    fontSize: 12,
  },
})
