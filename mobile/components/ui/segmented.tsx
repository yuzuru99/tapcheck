import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { radius, space, theme, type as typeScale } from '@/constants/theme'

export interface SegmentItem<K extends string> {
  key: K
  label: string
}

interface SegmentedProps<K extends string> {
  items: SegmentItem<K>[]
  value: K
  onChange: (value: K) => void
}

/** Pill segmented control used for the market categories. */
export function Segmented<K extends string>({ items, value, onChange }: SegmentedProps<K>) {
  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {items.map((item) => {
        const active = item.key === value
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.seg, active && styles.segActive]}
          >
            <Text style={[styles.text, active && styles.textActive]} numberOfLines={2}>
              {item.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  seg: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 6,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segActive: {
    backgroundColor: theme.accentWash,
    borderColor: theme.accentStroke,
  },
  text: {
    color: theme.textMuted,
    fontSize: typeScale.tiny,
    fontWeight: '700',
    paddingHorizontal: space.xs,
    textAlign: 'center',
  },
  textActive: { color: theme.accent, fontWeight: '800' },
})
