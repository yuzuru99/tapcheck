import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { space, theme, type as typeScale } from '@/constants/theme'

interface SectionHeaderProps {
  title: string
  /** Right-hand hint or action label. */
  action?: string
  onPressAction?: () => void
  hint?: string
}

export function SectionHeader({ title, action, onPressAction, hint }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {action ? (
        <Pressable onPress={onPressAction} hitSlop={8} accessibilityRole="button">
          <Text style={styles.action}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space.xl,
    marginBottom: space.md,
    gap: space.md,
  },
  title: { color: theme.text, fontSize: typeScale.label, fontWeight: '800', letterSpacing: -0.1 },
  hint: { color: theme.textDisabled, fontSize: typeScale.micro, fontWeight: '700', flex: 1, textAlign: 'right' },
  action: { color: theme.emerald, fontSize: typeScale.tiny, fontWeight: '800' },
})

/** Card container used by most screens. */
export function Card({
  children,
  style,
}: {
  children: React.ReactNode
  style?: React.ComponentProps<typeof View>['style']
}) {
  return <View style={[cardStyles.card, style]}>{children}</View>
}

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 20,
    padding: space.xl,
  },
})
