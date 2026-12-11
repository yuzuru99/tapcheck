import { ChevronLeft } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { theme } from '@/constants/theme'

export function PageHeading({
  eyebrow,
  title,
  description,
  icon,
  onBack,
}: {
  eyebrow: string
  title: string
  description?: string
  icon?: ReactNode
  onBack?: () => void
}) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingLine}>
        {onBack ? (
          <Pressable style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
            <ChevronLeft size={21} color={theme.accent} />
          </Pressable>
        ) : null}
        <View style={styles.headingCopy}>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {icon ? (
          <View style={styles.icon} accessible={false}>
            {icon}
          </View>
        ) : null}
      </View>
      {description ? <Text style={styles.description}>{description}</Text> : null}
    </View>
  )
}

export function SectionHeading({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.headingCopy}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {detail ? <Text style={styles.description}>{detail}</Text> : null}
      </View>
      {action}
    </View>
  )
}

export function WorkspaceButton({
  label,
  icon,
  onPress,
  disabled = false,
  quiet = false,
  accessibilityLabel,
  testID,
}: {
  label: string
  icon?: ReactNode
  onPress: () => void
  disabled?: boolean
  quiet?: boolean
  accessibilityLabel?: string
  testID?: string
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        quiet && styles.quiet,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
      {icon}
    </Pressable>
  )
}

export const workspaceStyles = StyleSheet.create({
  scroll: {
    width: '100%',
    maxWidth: 700,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 16,
  },
  panel: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 15,
    gap: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  body: { color: theme.textMuted, fontSize: 13, lineHeight: 19 },
})

const styles = StyleSheet.create({
  heading: { gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: theme.borderSoft },
  headingLine: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  headingCopy: { flex: 1, minWidth: 0, gap: 3 },
  eyebrow: { color: theme.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, textTransform: 'uppercase' },
  title: { color: theme.text, fontSize: 29, fontWeight: '800', letterSpacing: -0.8 },
  description: { color: theme.textMuted, fontSize: 12, lineHeight: 18 },
  icon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.accentStroke,
    backgroundColor: theme.accentWash,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: theme.surface,
  },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: theme.accentStroke,
    backgroundColor: theme.accentWash,
  },
  quiet: { backgroundColor: theme.bgSoft, borderColor: theme.border },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.72 },
  buttonLabel: { color: theme.text, fontWeight: '700', fontSize: 13, flexShrink: 1 },
})
