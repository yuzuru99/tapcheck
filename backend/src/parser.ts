import type { ParsedInput } from './types.js';

export const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SKR_DOMAIN_REGEX = /\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.skr)\b/i;
const TICKER_QUERY_REGEX = /^\$?[a-zA-Z0-9][a-zA-Z0-9._-]{1,19}$/;

const URL_PATTERNS: Array<{
  sourceHint: ParsedInput['sourceHint'];
  regex: RegExp;
}> = [
  {
    sourceHint: 'dexscreener',
    regex: /dexscreener\.com\/solana\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    sourceHint: 'pumpfun',
    regex: /pump\.fun\/(?:coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    sourceHint: 'birdeye',
    regex: /birdeye\.so\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    sourceHint: 'solscan',
    regex: /solscan\.io\/(?:token|account)\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    sourceHint: 'jupiter',
    regex: /jup\.ag\/(?:swap\/[^/\s]+-|tokens\/)([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
];

export function parseSolanaInput(rawInput: string): ParsedInput {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 512) {
    return { kind: 'UNKNOWN', value: '', sourceHint: 'raw' };
  }

  // 1. Direct base58 Solana address
  if (BASE58_REGEX.test(trimmed)) {
    return { kind: 'SOLANA_ADDRESS', value: trimmed, sourceHint: 'raw' };
  }

  // 2. .skr domain name (standalone or embedded in text)
  const skrMatch = trimmed.match(SKR_DOMAIN_REGEX);
  if (skrMatch && skrMatch[1]) {
    return {
      kind: 'SKR_DOMAIN',
      value: skrMatch[1].toLowerCase(),
      sourceHint: 'skr',
    };
  }

  // 3. Known Solana explorer / DEX / launchpad URLs
  for (const { sourceHint, regex } of URL_PATTERNS) {
    const match = trimmed.match(regex);
    if (match && match[1] && BASE58_REGEX.test(match[1])) {
      return { kind: 'SOLANA_ADDRESS', value: match[1], sourceHint };
    }
  }

  // 4. Free-form Telegram/X message containing a base58 Solana address
  const tokenCandidates = trimmed.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g);
  if (tokenCandidates) {
    for (const candidate of tokenCandidates) {
      if (BASE58_REGEX.test(candidate) && /[A-Z]/.test(candidate) && /[a-z0-9]/.test(candidate)) {
        return { kind: 'SOLANA_ADDRESS', value: candidate, sourceHint: 'text' };
      }
    }
  }

  // 5. Ticker / Symbol query (e.g. "NVDAx", "$BONK", "TSLAx")
  if (TICKER_QUERY_REGEX.test(trimmed) && !trimmed.includes('/')) {
    return {
      kind: 'SEARCH_QUERY',
      value: trimmed.replace(/^\$/, ''),
      sourceHint: 'search',
    };
  }

  return { kind: 'UNKNOWN', value: trimmed, sourceHint: 'raw' };
}
