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
  testID?: string
}

export function IconButton({ icon, onPress, accessibilityLabel, label, active, badge, testID }: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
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
      <View style={[styles.iconWrap, label && styles.tabIcon, label && active && styles.tabIconActive]}>{icon}</View>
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
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    padding: space.xs,
    gap: 3,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: { backgroundColor: theme.surface, borderColor: theme.borderSoft },
  iconWrap: { alignItems: 'center', justifyContent: 'center' },
  tabIcon: { width: 42, height: 24, borderRadius: radius.pill },
  tabIconActive: { backgroundColor: theme.accentWash },
  label: { color: theme.textMuted, fontSize: typeScale.tiny, fontWeight: '800' },
  labelActive: { color: theme.accent },
})
