import { extractClipboardSolanaCandidate } from './tapcheck-api'

const KNOWN_IN_APP_ROUTES = new Set(['', '/', '/index', '/history', '/compare', '/about', '/_sitemap'])

function decodeSafe(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * Normalizes incoming Android intent-filter URLs (`https://gmgn.ai/sol/token/<CA>`,
 * `https://pump.fun/coin/<CA>`, `https://dexscreener.com/solana/<CA>`, etc.) and
 * shared deep links (`tapcheck://t/<CA>`) into Expo Router's root inspector route
 * (`/?q=<CA>&t=<nonce>`) while preserving valid internal routes (`/compare?a=...`).
 */
export function rewriteIncomingSystemPath(path: string, nowMs: number = Date.now()): string {
  const trimmed = path.trim()
  if (!trimmed) return '/'

  // iOS/Android share-intent callback URI: land on HomeScreen while ShareIntentProvider reads payload
  if (trimmed.includes('dataUrl=')) return '/'

  // Strip custom app scheme (`tapcheck://...` or `exp+tapcheck://...`) to inspect the route path.
  // Note: for `tapcheck://history` or `tapcheck://t/<CA>`, the first segment sits right after `://`.
  const schemeMatch = trimmed.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/(.*)$/)
  let routeTarget = trimmed

  if (schemeMatch) {
    const scheme = trimmed.slice(0, trimmed.indexOf('://')).toLowerCase()
    const rest = schemeMatch[1] ?? ''
    if (scheme === 'http' || scheme === 'https') {
      // External web URL from Android intentFilters (pump.fun, gmgn.ai, dexscreener, photon, solscan)
      const candidate = extractClipboardSolanaCandidate(decodeSafe(trimmed))
      return candidate ? `/?q=${encodeURIComponent(candidate)}&t=${nowMs}` : '/'
    }
    routeTarget = rest.startsWith('/') ? rest : `/${rest}`
  }

  const qIndex = routeTarget.search(/[?#]/)
  const pathname = (qIndex === -1 ? routeTarget : routeTarget.slice(0, qIndex)).replace(/\/+$/, '') || '/'

  if (KNOWN_IN_APP_ROUTES.has(pathname)) {
    return trimmed
  }

  const candidate = extractClipboardSolanaCandidate(decodeSafe(trimmed))
  if (candidate) {
    return `/?q=${encodeURIComponent(candidate)}&t=${nowMs}`
  }

  return '/'
}
