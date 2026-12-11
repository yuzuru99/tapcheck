import React from 'react'
import { StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { radius, theme, toneColors, type as typeScale, type Tone } from '@/constants/theme'

export type PillSize = 'sm' | 'md'

interface PillProps {
  label: string
  tone?: Tone
  size?: PillSize
  style?: ViewStyle
  /** Optional leading glyph (emoji or a rendered icon). */
  leading?: React.ReactNode
}

/**
 * The one badge component: verdicts, badges, counters, network chips.
 * Replaces the ad-hoc `TagPill` copies so every badge shares the same
 * padding, radius and border weight.
 */
export function Pill({ label, tone = 'neutral', size = 'sm', style, leading }: PillProps) {
  const c = toneColors(tone)
  const compact = size === 'sm'
  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: c.bg,
          borderColor: c.border,
          paddingHorizontal: compact ? 8 : 10,
          paddingVertical: compact ? 3 : 5,
        },
        style,
      ]}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <Text
        style={[styles.text, { color: c.fg, fontSize: compact ? typeScale.micro : typeScale.tiny }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  leading: { marginRight: 4 },
  text: {
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
})

/** Convenience: neutral "muted label" chip used in list meta rows. */
export function MetaChip({ label }: { label: string }) {
  return (
    <View
      style={[
        styles.base,
        { backgroundColor: theme.neutralBg, borderColor: 'transparent', paddingHorizontal: 6, paddingVertical: 2 },
      ]}
    >
      <Text style={{ color: theme.textMuted, fontSize: typeScale.micro, fontWeight: '700' }}>{label}</Text>
    </View>
  )
}
