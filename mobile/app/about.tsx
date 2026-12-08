import * as WebBrowser from 'expo-web-browser'
import { useRouter } from 'expo-router'
import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  ChevronLeft,
  ExternalLink,
  FileText,
  Layers,
  Radar,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native'
import { Pill } from '@/components/ui/pill'
import { t, useLang, type Lang } from '@/services/i18n'
import { AppConfig } from '@/constants/app-config'
import { radius, space, theme, type as typeScale, type Tone } from '@/constants/theme'

const APP_VERSION = '1.0.0'

const PILLARS: { icon: React.ReactNode; tone: Tone; title: string; body: string }[] = [
  {
    icon: <ShieldCheck size={15} color={theme.emerald} strokeWidth={2.3} />,
    tone: 'emerald',
    title: 'Long-tail safety',
    body: 'Bundle concentration, dev wallet, mint & freeze authority, holder spread and pool age — scored 0–100 before you tap buy.',
  },
  {
    icon: <Layers size={15} color={theme.purpleText} strokeWidth={2.3} />,
    tone: 'purple',
    title: 'RWA fair price',
    body: 'Tokenised equities such as NVDAx and TSLAx are checked against the underlying market for a real fair-price spread.',
  },
  {
    icon: <Radar size={15} color={theme.amber} strokeWidth={2.3} />,
    tone: 'amber',
    title: 'Live watchers',
    body: 'Arm LP-drop, dip, pump or spread rules and get a background check every ~15 minutes with local notifications.',
  },
]

export default function AboutScreen() {
  const router = useRouter()
  const [lang, setLang] = useLang()

  const openUrl = (path: string) => {
    void WebBrowser.openBrowserAsync(`${AppConfig.apiBaseUrl}${path}`)
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={16} color={theme.text} strokeWidth={2.6} />
        </Pressable>
        <Text style={styles.topTitle}>About</Text>
        <View style={styles.backBtnSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <View style={styles.heroGlow} pointerEvents="none" />
          <View style={styles.heroTop}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>T</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.appName}>TapCheck</Text>
              <Text style={styles.appMeta}>v{APP_VERSION} · Solana Seeker</Text>
            </View>
            <Pill label="BETA" tone="emerald" />
          </View>
          <Text style={styles.tagline}>
            Two-mode pre-trade safety: bundle &amp; authority checks for long-tail memecoins, fair-price
            spread for tokenised RWAs.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>What it checks</Text>
          {PILLARS.map((p) => (
            <View key={p.title} style={styles.pillarRow}>
              <View style={[styles.pillarIcon, { backgroundColor: theme.neutralBg }]}>{p.icon}</View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pillarTitle}>{p.title}</Text>
                <Text style={styles.pillarBody}>{p.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('about.language')}</Text>
          <View style={styles.langRow}>
            {([
              { key: 'en' as Lang, label: 'English' },
              { key: 'id' as Lang, label: 'Bahasa Indonesia' },
            ]).map((opt) => {
              const active = lang === opt.key
              return (
                <Pressable
                  key={opt.key}
                  style={[styles.langBtn, active && styles.langBtnActive]}
                  onPress={() => setLang(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={opt.label}
                >
                  <Text style={[styles.langBtnText, active && styles.langBtnTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Data &amp; networks</Text>
          <Row label="Market & onchain data" value="CoinGecko API" />
          <Row label="Networks" value="Solana Devnet · Mainnet" />
          <Row label="Wallet" value="Seeker / Mobile Wallet Adapter" />
          <Row label="Onchain proof" value="Memo instruction sign" />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Legal</Text>
          <Pressable
            style={styles.linkRow}
            onPress={() => openUrl('/privacy')}
            accessibilityRole="button"
            accessibilityLabel="Open privacy policy"
          >
            <FileText size={14} color={theme.textMuted} strokeWidth={2.2} />
            <Text style={styles.linkText}>Privacy policy</Text>
            <ExternalLink size={13} color={theme.textDisabled} strokeWidth={2.2} />
          </Pressable>
          <Pressable
            style={styles.linkRow}
            onPress={() => openUrl('/terms')}
            accessibilityRole="button"
            accessibilityLabel="Open terms of use"
          >
            <FileText size={14} color={theme.textMuted} strokeWidth={2.2} />
            <Text style={styles.linkText}>Terms of use</Text>
            <ExternalLink size={13} color={theme.textDisabled} strokeWidth={2.2} />
          </Pressable>
          <Text style={styles.disclaimer}>
            TapCheck is a research tool, not financial advice. Scores are heuristics from public data —
            always verify before trading.
          </Text>
        </View>

        <View style={styles.creditCard}>
          <Sparkles size={14} color={theme.emerald} strokeWidth={2.2} />
          <Text style={styles.credit}>
            Built for the Solana Seeker · Superteam Earn submission
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.dataValue}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingBottom: space.md,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  backBtnSpacer: { width: 32 },
  topTitle: { color: theme.text, fontSize: typeScale.title, fontWeight: '800' },
  scroll: { paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.lg },
  hero: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.xl,
    overflow: 'hidden',
    gap: space.md,
  },
  heroGlow: {
    position: 'absolute',
    top: -70,
    right: -40,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(20,241,149,0.10)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  logo: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.emeraldBg,
    borderWidth: 1,
    borderColor: theme.emeraldBorder,
  },
  logoText: { color: theme.emerald, fontSize: 21, fontWeight: '900' },
  appName: { color: theme.text, fontSize: typeScale.h2, fontWeight: '900', letterSpacing: -0.4 },
  appMeta: { color: theme.textDisabled, fontSize: typeScale.caption, fontWeight: '600', marginTop: 2 },
  tagline: { color: theme.textMuted, fontSize: typeScale.body, lineHeight: 18 },
  card: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.lg,
  },
  sectionTitle: { color: theme.text, fontSize: typeScale.label, fontWeight: '800' },
  pillarRow: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  pillarIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarTitle: { color: theme.text, fontSize: typeScale.body, fontWeight: '800' },
  pillarBody: { color: theme.textMuted, fontSize: typeScale.caption, lineHeight: 16, marginTop: 3 },
  dataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.lg,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingTop: space.md,
  },
  dataLabel: { color: theme.textMuted, fontSize: typeScale.caption, fontWeight: '600' },
  dataValue: { color: theme.text, fontSize: typeScale.caption, fontWeight: '700', textAlign: 'right' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingTop: space.md,
  },
  linkText: { color: theme.text, fontSize: typeScale.body, fontWeight: '700', flex: 1 },
  langRow: { flexDirection: 'row', gap: 8 },
  langBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surfaceElevated,
    alignItems: 'center',
  },
  langBtnActive: { borderColor: theme.emerald, backgroundColor: 'rgba(20, 241, 149, 0.12)' },
  langBtnText: { color: theme.textMuted, fontSize: 12, fontWeight: '700' },
  langBtnTextActive: { color: theme.emerald },
  disclaimer: { color: theme.textDisabled, fontSize: typeScale.micro, lineHeight: 15 },
  creditCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.md,
  },
  credit: { color: theme.textMuted, fontSize: typeScale.micro, fontWeight: '600' },
})
