import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { theme, toneColors, type as typeScale, type Tone } from '@/constants/theme'

interface ScoreRingProps {
  /** 0–100. Anything outside is clamped. */
  value: number
  size?: number
  thickness?: number
  tone?: Tone
  /** Overrides the centre label (e.g. "92" or "—"). */
  label?: string
}

/**
 * Compact circular gauge for the TapCheck risk score. Reads faster than a
 * number in a pill: the arc length *is* the score.
 */
export function ScoreRing({
  value,
  size = 34,
  thickness = 3,
  tone = 'emerald',
  label,
}: ScoreRingProps) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  const { fg } = toneColors(tone)
  const text = label ?? (Number.isFinite(value) ? String(Math.round(pct)) : '—')

  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`Risk score ${text} of 100`}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={theme.borderSoft}
          strokeWidth={thickness}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={fg}
          strokeWidth={thickness}
          fill="none"
          strokeDasharray={`${(circumference * pct) / 100} ${circumference}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.center}>
          <Text style={{ color: fg, fontSize: Math.max(9, size * 0.3), fontWeight: '800' }}>
            {text}
          </Text>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  legend: { color: theme.textMuted, fontSize: typeScale.micro },
})
