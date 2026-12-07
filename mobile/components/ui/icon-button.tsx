import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { radius, space, theme, type as typeScale } from '@/constants/theme'

interface IconButtonProps {
  icon: React.ReactNode
  onPress: () => void
  accessibilityLabel: string
  /** Optional small text label (used in the tab bar). */
  label?: string
  active?: boolean
  badge?: string | number
}

export function IconButton({ icon, onPress, accessibilityLabel, label, active, badge }: IconButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [
        label ? styles.tab : styles.round,
        active && (label ? styles.tabActive : styles.roundActive),
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={styles.iconWrap}>{icon}</View>
      {label ? (
        <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
          {label}
          {badge !== undefined && badge !== 0 ? ` ${badge}` : ''}
        </Text>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  round: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  roundActive: { borderColor: theme.emeraldBorder, backgroundColor: theme.emeraldBg },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.md, gap: 3 },
  tabActive: {},
  iconWrap: { alignItems: 'center', justifyContent: 'center' },
  label: { color: theme.textDisabled, fontSize: typeScale.micro, fontWeight: '800' },
  labelActive: { color: theme.emerald },
})
