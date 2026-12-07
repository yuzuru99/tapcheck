import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { radius, space, theme, toneColors, type as typeScale, type Tone } from '@/constants/theme'

interface StatTileProps {
  label: string
  value: string
  tone?: Tone
  sub?: string
  /** Render the value in muted colour (unknown / n/a). */
  muted?: boolean
}

/**
 * One cell of the safety grid: uppercase micro label, bold value, coloured
 * status dot. Keeps ~6 metrics readable on a 360 dp screen.
 */
export function StatTile({ label, value, tone = 'emerald', sub, muted }: StatTileProps) {
  const c = toneColors(tone)
  return (
    <View style={styles.tile}>
      <View style={styles.labelRow}>
        <View style={[styles.dot, { backgroundColor: muted ? theme.textDisabled : c.fg }]} />
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={[styles.value, { color: muted ? theme.textMuted : theme.text }]} numberOfLines={1}>
        {value}
      </Text>
      {sub ? (
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.sm,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: {
    color: theme.textMuted,
    fontSize: typeScale.micro,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  value: { fontSize: typeScale.label, fontWeight: '800', marginTop: 6 },
  sub: { color: theme.textDisabled, fontSize: typeScale.micro, marginTop: 3, fontWeight: '600' },
})
