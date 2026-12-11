import Clipboard from '@react-native-clipboard/clipboard'
import * as IntentLauncher from 'expo-intent-launcher'
import * as WebBrowser from 'expo-web-browser'
import { Platform } from 'react-native'

/**
 * Swap hand-off: TapCheck opens a wallet's own swap screen and never builds or
 * signs a transaction itself. The wallet quotes, the user types the amount, and
 * the wallet asks for approval.
 *
 * What each wallet accepts was checked on a Seeker with adb (dumpsys package):
 * - Backpack opens its swap screen from `backpack://ul/v1/wallet/swap?from=<mint>&to=<mint>`
 *   with both tokens filled in. It only reads the link on a fresh start, so the
 *   intent clears Backpack's task first.
 * - Seed Vault Wallet (the Seeker's built-in wallet) registers no swap link, only
 *   Solana Pay (`solana:`) and Mobile Wallet Adapter. TapCheck copies the mint
 *   and opens the wallet; the user pastes it into the swap token search.
 * - Jupiter on the web is the fallback that works on any phone.
 */

export const SOL_MINT = 'So11111111111111111111111111111111111111112'
/** Native SOL as wallets list it (System Program id): SOL itself, never a swap target. */
const NATIVE_SOL_ADDRESS = '11111111111111111111111111111111'
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const BACKPACK = {
  packageName: 'app.backpack.mobile.standalone',
  className: 'app.backpack.mobile.standalone.MainActivity',
} as const

export const SEED_VAULT_WALLET = {
  packageName: 'com.solanamobile.wallet',
  className: 'com.solanamobile.wallet.MainActivity',
} as const

const ACTION_VIEW = 'android.intent.action.VIEW'
const ACTION_MAIN = 'android.intent.action.MAIN'
const CATEGORY_LAUNCHER = 'android.intent.category.LAUNCHER'
const FLAG_ACTIVITY_NEW_TASK = 0x10000000
/** Restarts Backpack's task so it reads the link even if it was already open. */
const FLAG_ACTIVITY_CLEAR_TASK = 0x00008000
/** After this long without an error the wallet has opened (a new task never reports back). */
const LAUNCH_SETTLE_MS = 1_500

export type SwapTarget = 'backpack' | 'seed-vault' | 'jupiter'

export type SwapOutcome =
  | { ok: true; target: SwapTarget; copiedMint: boolean }
  | { ok: false; target: SwapTarget; reason: 'not_installed' | 'unsupported'; copiedMint: boolean }

export interface SwapDeps {
  startActivityAsync: (action: string, params: IntentLauncher.IntentLauncherParams) => Promise<unknown>
  setClipboard: (text: string) => void
  openBrowser: (url: string) => Promise<unknown>
  platform: string
}

const defaultDeps: SwapDeps = {
  startActivityAsync: (action, params) => IntentLauncher.startActivityAsync(action, params),
  setClipboard: (text) => Clipboard.setString(text),
  openBrowser: (url) => WebBrowser.openBrowserAsync(url),
  platform: Platform.OS,
}

/** A swap makes sense for any SPL mint except SOL itself (the side being sold). */
export function canSwapToken(mint: string | null | undefined): mint is string {
  return typeof mint === 'string' && SOLANA_ADDRESS.test(mint) && mint !== SOL_MINT && mint !== NATIVE_SOL_ADDRESS
}

export function backpackSwapUrl(outputMint: string, inputMint: string = SOL_MINT): string {
  return `backpack://ul/v1/wallet/swap?from=${encodeURIComponent(inputMint)}&to=${encodeURIComponent(outputMint)}`
}

export function jupiterSwapUrl(outputMint: string, inputMint: string = SOL_MINT): string {
  const from = inputMint === SOL_MINT ? 'SOL' : inputMint
  return `https://jup.ag/swap/${encodeURIComponent(from)}-${encodeURIComponent(outputMint)}`
}

/**
 * Resolves once Android accepted the intent, rejects if no app can take it.
 * A new-task launch may never report a result, so silence counts as success.
 */
function launch(deps: SwapDeps, action: string, params: IntentLauncher.IntentLauncherParams): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve()
    }, LAUNCH_SETTLE_MS)
    deps.startActivityAsync(action, params).then(
      () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve()
      },
      (err: unknown) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

export async function openSwap(target: SwapTarget, mint: string, deps: SwapDeps = defaultDeps): Promise<SwapOutcome> {
  if (target === 'jupiter') {
    await deps.openBrowser(jupiterSwapUrl(mint))
    return { ok: true, target, copiedMint: false }
  }
  if (deps.platform !== 'android') return { ok: false, target, reason: 'unsupported', copiedMint: false }

  if (target === 'backpack') {
    const params = { data: backpackSwapUrl(mint), flags: FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_CLEAR_TASK }
    try {
      // Explicit component: no other app that claims backpack:// can take the link.
      await launch(deps, ACTION_VIEW, { ...params, ...BACKPACK })
      return { ok: true, target, copiedMint: false }
    } catch {
      try {
        // Backpack renamed its activity: let Android route the link instead.
        await launch(deps, ACTION_VIEW, params)
        return { ok: true, target, copiedMint: false }
      } catch {
        return { ok: false, target, reason: 'not_installed', copiedMint: false }
      }
    }
  }

  // Seed Vault Wallet has no swap link: hand over the mint on the clipboard.
  deps.setClipboard(mint)
  try {
    await launch(deps, ACTION_MAIN, {
      ...SEED_VAULT_WALLET,
      category: CATEGORY_LAUNCHER,
      flags: FLAG_ACTIVITY_NEW_TASK,
    })
    return { ok: true, target, copiedMint: true }
  } catch {
    return { ok: false, target, reason: 'not_installed', copiedMint: true }
  }
}
