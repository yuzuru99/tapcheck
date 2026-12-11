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
    'swap.button': 'Swap',
    'swap.sheetTitle': 'Buy with your wallet:',
    'swap.sheetBody': 'TapCheck never signs. Your wallet quotes the price and asks you to approve.',
    'swap.prefilled': 'PRE-FILLED',
    'swap.backpackHint': 'SOL → token already filled in. Just enter the amount.',
    'swap.seedVaultHint': 'Contract copied. In Swap, paste it into the token search.',
    'swap.jupiterHint': 'Opens jup.ag in the browser with the pair filled in.',
    'swap.notInstalled': 'This wallet is not installed on this phone.',
    'swap.notInstalledCopied': 'Seed Vault Wallet is not on this phone. The contract is still copied.',
    'swap.cancel': 'Cancel',
    'swap.riskTitle': 'High-risk token',
    'swap.riskBody': 'TapCheck rated this token HIGH RISK. Only continue if you accept losing the whole amount.',
    'swap.honeypotBody': 'No route to sell this token back to SOL was found. You may not be able to sell it.',
    'swap.continue': 'Continue anyway',
    'swap.openedBackpack': 'Backpack opened with SOL → {symbol}. Enter the amount there.',
    'swap.openedSeedVault': 'Contract copied. In Seed Vault Wallet tap Swap and paste it into the token search.',
    'swap.openedJupiter': 'Jupiter opened with SOL → {symbol}.',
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
    'swap.button': 'Swap',
    'swap.sheetTitle': 'Beli lewat wallet:',
    'swap.sheetBody': 'TapCheck tidak pernah sign. Wallet kamu yang menampilkan harga dan meminta persetujuan.',
    'swap.prefilled': 'TERISI OTOMATIS',
    'swap.backpackHint': 'SOL → token sudah terisi. Tinggal masukkan jumlah.',
    'swap.seedVaultHint': 'CA disalin. Di menu Swap, tempel CA di pencarian token.',
    'swap.jupiterHint': 'Buka jup.ag di browser dengan pasangan token terisi.',
    'swap.notInstalled': 'Wallet ini tidak terpasang di HP ini.',
    'swap.notInstalledCopied': 'Seed Vault Wallet tidak ada di HP ini. CA tetap sudah disalin.',
    'swap.cancel': 'Batal',
    'swap.riskTitle': 'Token berisiko tinggi',
    'swap.riskBody':
      'TapCheck menilai token ini RISIKO TINGGI. Lanjutkan hanya jika kamu siap kehilangan seluruh dana.',
    'swap.honeypotBody': 'Tidak ada rute untuk menjual token ini kembali ke SOL. Kamu mungkin tidak bisa menjualnya.',
    'swap.continue': 'Tetap lanjut',
    'swap.openedBackpack': 'Backpack terbuka dengan SOL → {symbol}. Masukkan jumlahnya di sana.',
    'swap.openedSeedVault': 'CA disalin. Di Seed Vault Wallet tekan Swap lalu tempel di pencarian token.',
    'swap.openedJupiter': 'Jupiter terbuka dengan SOL → {symbol}.',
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
