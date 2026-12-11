import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'

/**
 * Tiny dependency-free i18n.
 *
 * Only strings the app renders itself live here; risk reasons come from the
 * backend and stay English until the API ships translated copy.
 */

export type Lang = 'id' | 'en'

const STORAGE_KEY = 'tapcheck:lang_v1'

const DICT = {
  en: {
    'tab.check': 'Check',
    'tab.wallet': 'Wallet',
    'tab.radar': 'Radar',
    'radar.add.full': 'Radar is full. Remove a watcher in Radar before adding another.',
    'radar.add.duplicate': 'This watcher is already in Radar.',
    'radar.add.loading': 'Radar is still loading. Try again in a moment.',
    'verdict.low': 'LOW RISK',
    'verdict.moderate': 'MODERATE',
    'verdict.high': 'HIGH RISK',
    'verdict.issuer': 'ISSUER MANAGED',
    'check.heroTitle': 'Check before you buy',
    'check.heroBody': 'Paste a mint, pool, DexScreener link, ticker or .skr handle.',
    'check.inspect': 'Inspect',
    'check.placeholder': 'Ticker, CA, pool URL or .skr',
    'check.recent': 'Recent',
    'check.console': 'SOLANA SCANNER',
    'check.consoleTitle': 'Scan before you trade',
    'check.consoleIntro': 'Find token risks or compare a tokenized asset with its market price.',
    'check.fieldLabel': 'Token address, ticker, or link',
    'check.consolePlaceholder': 'e.g. BONK or a pool link',
    'check.paste': 'Paste detected address or link',
    'check.runScan': 'Scan asset',
    'check.scanning': 'Scanning asset...',
    'check.tokenRisk': 'Token risk',
    'check.rwaSpread': 'RWA price spread',
    'check.examples': 'Quick scans',
    'check.quickScan': 'Quick check',
    'history.title': 'History',
    'history.intro': 'Stored on this device only. Tap an entry to run the check again.',
    'history.empty': 'No checks yet. Inspect a token on the Check tab and it lands here.',
    'history.clear': 'Clear history',
    'history.score': 'Score',
    'common.back': 'Back',
    'about.language': 'Language',
  },
  id: {
    'tab.check': 'Cek',
    'tab.wallet': 'Dompet',
    'tab.radar': 'Radar',
    'radar.add.full': 'Radar penuh. Hapus satu pemantau di Radar sebelum menambahkan yang baru.',
    'radar.add.duplicate': 'Pemantau ini sudah ada di Radar.',
    'radar.add.loading': 'Radar masih memuat. Coba lagi sebentar.',
    'verdict.low': 'RISIKO RENDAH',
    'verdict.moderate': 'SEDANG',
    'verdict.high': 'RISIKO TINGGI',
    'verdict.issuer': 'DIKELOLA ISSUER',
    'check.heroTitle': 'Cek dulu sebelum beli',
    'check.heroBody': 'Tempel mint, pool, link DexScreener, ticker, atau handle .skr.',
    'check.inspect': 'Periksa',
    'check.placeholder': 'Ticker, CA, link pool, atau .skr',
    'check.recent': 'Terakhir',
    'check.console': 'PEMINDAI SOLANA',
    'check.consoleTitle': 'Cek sebelum trading',
    'check.consoleIntro': 'Cek risiko token atau bandingkan harga aset tokenisasi dengan harga pasar.',
    'check.fieldLabel': 'Alamat token, simbol, atau tautan',
    'check.consolePlaceholder': 'Contoh: BONK atau tautan pool',
    'check.paste': 'Tempel alamat atau tautan yang terdeteksi',
    'check.runScan': 'Cek aset',
    'check.scanning': 'Sedang cek aset...',
    'check.tokenRisk': 'Risiko token',
    'check.rwaSpread': 'Selisih harga RWA',
    'check.examples': 'Cek cepat',
    'check.quickScan': 'Cek cepat',
    'history.title': 'Riwayat',
    'history.intro': 'Hanya tersimpan di HP ini. Ketuk satu baris untuk cek ulang.',
    'history.empty': 'Belum ada cek. Periksa token di tab Cek, otomatis masuk sini.',
    'history.clear': 'Hapus riwayat',
    'history.score': 'Skor',
    'common.back': 'Kembali',
    'about.language': 'Bahasa',
  },
} as const

export type I18nKey = keyof (typeof DICT)['en']

let currentLang: Lang = 'en'
const listeners = new Set<() => void>()

export function getLang(): Lang {
  return currentLang
}

export async function initLang(): Promise<Lang> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    if (stored === 'id' || stored === 'en') {
      currentLang = stored
      listeners.forEach((fn) => fn())
    }
  } catch {
    // default language stands
  }
  return currentLang
}

export async function setLang(lang: Lang): Promise<void> {
  currentLang = lang
  listeners.forEach((fn) => fn())
  try {
    await AsyncStorage.setItem(STORAGE_KEY, lang)
  } catch {
    // ignore
  }
}

/** Translate a key for whichever language is active right now. */
export function t(key: I18nKey): string {
  return DICT[currentLang][key] ?? DICT.en[key] ?? key
}

/** Verdict label, so the same wording is used on every screen. */
export function verdictText(verdict: string): string {
  switch (verdict) {
    case 'LOW_RISK':
      return t('verdict.low')
    case 'MODERATE_RISK':
      return t('verdict.moderate')
    case 'HIGH_RISK':
      return t('verdict.high')
    case 'ISSUER_MANAGED':
      return t('verdict.issuer')
    default:
      return verdict.replace(/_/g, ' ')
  }
}

/** Re-renders the caller whenever the language changes. */
export function useLang(): [Lang, (lang: Lang) => void] {
  const [lang, setLocalLang] = useState<Lang>(currentLang)

  useEffect(() => {
    const sync = () => setLocalLang(currentLang)
    listeners.add(sync)
    return () => {
      listeners.delete(sync)
    }
  }, [])

  const change = useCallback((next: Lang) => {
    void setLang(next)
  }, [])

  return [lang, change]
}
