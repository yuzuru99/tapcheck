import { ArrowUpRight, ClipboardPaste, ScanLine, Search, ShieldCheck, TrendingUp } from 'lucide-react-native'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { theme, toneColors } from '@/constants/theme'
import { t } from '@/services/i18n'
import type { BadgeTone } from '@/services/tapcheck-api'

export interface CheckExample {
  label: string
  value: string
  tone: BadgeTone
}

interface CheckStartProps {
  input: string
  clipboardCandidate: string | null
  busy: boolean
  error: string | null
  examples: readonly CheckExample[]
  onChange: (value: string) => void
  onInspect: (value: string) => void
}

const mint = theme.accent
const ink = theme.text
const mutedInk = theme.textMuted
const line = theme.borderStrong

export function CheckStart({ input, clipboardCandidate, busy, error, examples, onChange, onInspect }: CheckStartProps) {
  const canInspect = Boolean(input.trim()) && !busy
  const canPaste = !busy && Boolean(clipboardCandidate && clipboardCandidate !== input)
  const submit = () => {
    if (canInspect) onInspect(input)
  }

  return (
    <>
      <View style={styles.console}>
        <View style={styles.art} pointerEvents="none" accessible={false}>
          <Svg width={174} height={174} viewBox="0 0 174 174">
            <Circle cx={112} cy={64} r={35} fill="none" stroke={line} />
            <Circle cx={112} cy={64} r={55} fill="none" stroke={line} />
            <Circle cx={112} cy={64} r={76} fill="none" stroke={line} />
            <Path d="M112 0 V140 M36 64 H174" stroke={line} />
            <Circle cx={148} cy={64} r={4} fill={mutedInk} />
          </Svg>
        </View>
        <View style={styles.kickerRow}>
          <ScanLine size={15} color={ink} strokeWidth={2.5} />
          <Text style={styles.kicker}>{t('check.console')}</Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {t('check.consoleTitle')}
        </Text>
        <Text style={styles.subtitle}>{t('check.consoleIntro')}</Text>

        <View style={styles.form}>
          <Text style={styles.fieldLabel}>{t('check.fieldLabel')}</Text>
          <View style={styles.field}>
            <Search size={17} color={mutedInk} />
            <TextInput
              testID="check-input"
              accessibilityLabel={t('check.fieldLabel')}
              placeholder={t('check.consolePlaceholder')}
              placeholderTextColor={mutedInk}
              value={input}
              onChangeText={onChange}
              onSubmitEditing={submit}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.input}
            />
            {canPaste ? (
              <Pressable
                style={styles.paste}
                accessibilityRole="button"
                accessibilityLabel={t('check.paste')}
                onPress={() => clipboardCandidate && onChange(clipboardCandidate)}
              >
                <ClipboardPaste size={16} color={ink} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            testID="check-submit"
            disabled={!canInspect}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canInspect, busy }}
            style={({ pressed }) => [styles.submit, !canInspect && !busy && styles.disabled, pressed && styles.pressed]}
            onPress={submit}
          >
            <Text style={styles.submitLabel}>{t(busy ? 'check.scanning' : 'check.runScan')}</Text>
            {busy ? <ActivityIndicator size="small" color={mint} /> : <ArrowUpRight size={19} color={mint} />}
          </Pressable>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
        </View>

        <View style={styles.coverage}>
          <View style={styles.coverageItem}>
            <ShieldCheck size={15} color={mutedInk} />
            <Text style={styles.coverageLabel}>{t('check.tokenRisk')}</Text>
          </View>
          <View style={styles.coverageItem}>
            <TrendingUp size={15} color={mutedInk} />
            <Text style={styles.coverageLabel}>{t('check.rwaSpread')}</Text>
          </View>
        </View>
      </View>

      <View style={styles.examples}>
        <Text style={styles.examplesHeading} accessibilityRole="header">
          {t('check.examples')}
        </Text>
        <View style={styles.exampleRow}>
          {examples.map(({ label, value, tone }) => (
            <Pressable
              key={value}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${t('check.quickScan')} ${label}`}
              onPress={() => onInspect(value)}
              style={({ pressed }) => [styles.example, pressed && styles.pressed, busy && styles.exampleBusy]}
            >
              <View style={[styles.dot, { backgroundColor: toneColors(tone).fg }]} />
              <Text style={styles.exampleLabel}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  console: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    overflow: 'hidden',
    gap: 8,
  },
  art: { position: 'absolute', right: -29, top: -25, opacity: 0.35 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  kicker: { fontSize: 10, fontWeight: '900', letterSpacing: 1.6, color: ink },
  title: { color: ink, fontSize: 33, fontWeight: '900', letterSpacing: -1.6 },
  subtitle: { color: mutedInk, fontSize: 13, lineHeight: 19, maxWidth: 330 },
  form: { gap: 6, marginTop: 6 },
  fieldLabel: { color: ink, fontSize: 12, fontWeight: '800' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 48,
    paddingLeft: 12,
    paddingRight: 5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: theme.bgSoft,
  },
  input: { flex: 1, minWidth: 0, minHeight: 46, color: ink, fontSize: 14 },
  paste: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  submit: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    minHeight: 47,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: theme.accentWash,
    borderWidth: 1,
    borderColor: theme.accentStroke,
    borderRadius: 11,
    marginTop: 2,
  },
  submitLabel: { color: ink, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.72 },
  error: { color: theme.red, fontSize: 12, fontWeight: '700', marginTop: 3 },
  coverage: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    rowGap: 7,
    paddingTop: 10,
    marginTop: 3,
    borderTopWidth: 1,
    borderTopColor: line,
  },
  coverageItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coverageLabel: { color: mutedInk, fontSize: 11, fontWeight: '700' },
  examples: { gap: 8, paddingVertical: 4 },
  examplesHeading: { color: theme.text, fontSize: 13, fontWeight: '800' },
  exampleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  example: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 9,
    backgroundColor: theme.surface,
  },
  dot: { width: 5, height: 5, borderRadius: 3 },
  exampleLabel: { color: theme.text, fontSize: 11, fontWeight: '800' },
  exampleBusy: { opacity: 0.55 },
})
