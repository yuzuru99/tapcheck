import { ArrowLeftRight, Globe, ShieldCheck, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { radius, space, theme, type as typeScale } from '@/constants/theme'
import { t, type I18nKey } from '@/services/i18n'
import { openSwap, type SwapOutcome, type SwapTarget } from '@/services/swap-handoff'

interface SwapSheetProps {
  visible: boolean
  mint: string
  symbol: string
  onClose: () => void
  /** Called after a wallet opened, so the screen can say what happened. */
  onOpened: (outcome: SwapOutcome) => void
}

interface SwapOption {
  target: SwapTarget
  title: string
  hint: I18nKey
  icon: typeof Wallet
  recommended?: boolean
}

const OPTIONS: SwapOption[] = [
  { target: 'backpack', title: 'Backpack', hint: 'swap.backpackHint', icon: ArrowLeftRight, recommended: true },
  { target: 'seed-vault', title: 'Seed Vault Wallet', hint: 'swap.seedVaultHint', icon: Wallet },
  { target: 'jupiter', title: 'Jupiter', hint: 'swap.jupiterHint', icon: Globe },
]

/**
 * Picks the wallet that will run the swap. TapCheck only opens it: the wallet
 * quotes, the user types the amount and approves there.
 */
export function SwapSheet({ visible, mint, symbol, onClose, onOpened }: SwapSheetProps) {
  const [busy, setBusy] = useState<SwapTarget | null>(null)
  const [failed, setFailed] = useState<SwapTarget | null>(null)

  const choose = async (target: SwapTarget) => {
    if (busy) return
    setBusy(target)
    setFailed(null)
    try {
      const outcome = await openSwap(target, mint)
      if (outcome.ok) {
        onOpened(outcome)
        onClose()
      } else {
        setFailed(target)
      }
    } catch {
      setFailed(target)
    } finally {
      setBusy(null)
    }
  }

  const close = () => {
    setFailed(null)
    onClose()
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('swap.cancel')} />
      <View style={styles.sheet} testID="swap-sheet">
        <View style={styles.grabber} />
        <Text style={styles.title}>
          {t('swap.sheetTitle')} {symbol}
        </Text>
        <View style={styles.noteRow}>
          <ShieldCheck size={14} color={theme.emerald} />
          <Text style={styles.note}>{t('swap.sheetBody')}</Text>
        </View>

        {OPTIONS.map(({ target, title, hint, icon: Icon, recommended }) => (
          <Pressable
            key={target}
            testID={`swap-option-${target}`}
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${t(hint)}`}
            onPress={() => void choose(target)}
            style={({ pressed }) => [styles.option, recommended && styles.optionRecommended, pressed && styles.pressed]}
          >
            <View style={[styles.iconWrap, recommended && styles.iconWrapRecommended]}>
              <Icon size={18} color={recommended ? theme.inkOnAccent : theme.text} />
            </View>
            <View style={styles.optionText}>
              <View style={styles.optionTitleRow}>
                <Text style={styles.optionTitle}>{title}</Text>
                {recommended ? <Text style={styles.badge}>{t('swap.prefilled')}</Text> : null}
              </View>
              <Text style={styles.optionHint}>{t(hint)}</Text>
              {failed === target ? (
                <Text style={styles.error} accessibilityLiveRegion="polite">
                  {target === 'seed-vault' ? t('swap.notInstalledCopied') : t('swap.notInstalled')}
                </Text>
              ) : null}
            </View>
            {busy === target ? <ActivityIndicator color={theme.emerald} /> : null}
          </Pressable>
        ))}

        <Pressable onPress={close} style={styles.cancel} accessibilityRole="button">
          <Text style={styles.cancelText}>{t('swap.cancel')}</Text>
        </Pressable>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderColor: theme.border,
    borderWidth: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.borderStrong,
    marginBottom: space.sm,
  },
  title: { color: theme.text, fontSize: typeScale.h2, fontWeight: '800' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  note: { color: theme.textMuted, fontSize: typeScale.caption, flex: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surfaceElevated,
  },
  optionRecommended: { borderColor: theme.emeraldBorder, backgroundColor: theme.emeraldBg },
  pressed: { opacity: 0.75 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surfaceRaised,
  },
  iconWrapRecommended: { backgroundColor: theme.emerald },
  optionText: { flex: 1, gap: 2 },
  optionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  optionTitle: { color: theme.text, fontSize: typeScale.label, fontWeight: '800' },
  badge: {
    color: theme.emerald,
    fontSize: typeScale.micro,
    fontWeight: '800',
    borderColor: theme.emeraldBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 1,
  },
  optionHint: { color: theme.textMuted, fontSize: typeScale.caption },
  error: { color: theme.red, fontSize: typeScale.caption, marginTop: 2 },
  cancel: { alignItems: 'center', paddingVertical: space.lg },
  cancelText: { color: theme.textMuted, fontSize: typeScale.label, fontWeight: '700' },
})
