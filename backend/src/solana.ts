import { parseMintRiskFlags, type MintRiskFlags } from './mintRisk.js';

export const SKR_TOKEN_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const LEGACY_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
/** Both SPL Token programs — a mint account may be owned by either. */
const SPL_TOKEN_PROGRAMS = new Set([LEGACY_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]);

interface RpcResponse<T> {
  result?: T;
  error?: { message?: string };
}

async function rpcCallOnce<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const json = (await res.json()) as RpcResponse<T>;
    return json.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Tries the configured RPC, then public fallbacks.
 *
 * The Solana public endpoint blocks Cloudflare Worker egress with HTTP 403
 * ("Your IP or provider is blocked"), which silently turned every on-chain read
 * into "Unknown" in production. Reading through a fallback keeps the chain data
 * authoritative instead of falling back to CoinGecko guesses.
 */
export const FALLBACK_RPCS = [
  'https://solana-rpc.publicnode.com',
  // Second keyless endpoint: answers account reads (getAccountInfo,
  // getMultipleAccounts) when publicnode drops Worker egress, which it does
  // intermittently. It does not serve indexed calls (getTokenAccountsByOwner).
  'https://solana-mainnet.gateway.tatum.io',
];

/** Endpoints tried for one call: the configured RPC first, then each distinct fallback. */
export function rpcCandidates(rpcUrl: string): string[] {
  return [...new Set([rpcUrl, ...FALLBACK_RPCS])];
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  for (const url of rpcCandidates(rpcUrl)) {
    const result = await rpcCallOnce<T>(url, method, params);
    if (result !== null) return result;
  }
  return null;
}

/**
 * Reads the mint / freeze authority from the mint account itself.
 *
 * CoinGecko's token info often omits `mint_authority` / `freeze_authority`
 * (especially for Token-2022 mints and freshly indexed pools), which used to
 * surface as "Unknown" in the app. The chain is the source of truth: a missing
 * authority in the parsed mint account means the authority was revoked.
 *
 * Token-2022 also hides real risk in its extensions (transfer fee, permanent
 * delegate, transfer hook, default-frozen accounts), so the whole mint account
 * is parsed rather than just the two authority fields.
 */
export async function getMintRiskFlags(
  rpcUrl: string,
  mintAddress: string
): Promise<MintRiskFlags> {
  const result = await rpcCall<{ value?: unknown }>(rpcUrl, 'getAccountInfo', [
    mintAddress,
    { encoding: 'jsonParsed' },
  ]);
  return parseMintRiskFlags(result?.value ?? null);
}

/** @deprecated use getMintRiskFlags — kept for callers that only need authorities. */
export async function getMintAuthorityFlags(
  rpcUrl: string,
  mintAddress: string
): Promise<{ mintAuthorityEnabled: boolean | null; freezeAuthorityEnabled: boolean | null }> {
  const result = await rpcCall<{
    value?: {
      owner?: string;
      data?: {
        parsed?: {
          info?: { mintAuthority?: string | null; freezeAuthority?: string | null };
        };
      };
    } | null;
  }>(rpcUrl, 'getAccountInfo', [mintAddress, { encoding: 'jsonParsed' }]);

  const account = result?.value;
  // Not a token mint (system account, pool, wallet) — leave the caller's value.
  if (!account?.owner || !SPL_TOKEN_PROGRAMS.has(account.owner)) {
    return { mintAuthorityEnabled: null, freezeAuthorityEnabled: null };
  }

  const info = account.data?.parsed?.info;
  // Only mint accounts carry `decimals`; token accounts (ATAs, pool vaults) and
  // Token-2022 group accounts do not — report "unknown" instead of a false read.
  if (!info || typeof (info as { decimals?: number }).decimals !== "number") {
    return { mintAuthorityEnabled: null, freezeAuthorityEnabled: null };
  }

  return {
    mintAuthorityEnabled: info.mintAuthority != null,
    freezeAuthorityEnabled: info.freezeAuthority != null,
  };
}

const SYSTEM_PROGRAM = '11111111111111111111111111111111';

/**
 * True when the address is a plain wallet (owned by the System Program), so a
 * wallet pasted into Check can be sent to the Wallet tab instead of "not found".
 * Unknown (RPC down, account never funded) is false: the caller keeps its
 * normal not-found answer.
 */
export async function isWalletAccount(rpcUrl: string, address: string): Promise<boolean> {
  const info = await rpcCall<{ value: { owner?: string } | null }>(rpcUrl, 'getAccountInfo', [
    address,
    { encoding: 'base64', dataSlice: { offset: 0, length: 0 } },
  ]);
  return info?.value?.owner === SYSTEM_PROGRAM;
}

/**
 * SKR held by the wallet, or null when no endpoint could answer.
 *
 * getTokenAccountsByOwner is an "indexed" call that the keyless fallbacks
 * refuse, so without a SOLANA_MAINNET_RPC that serves it this is null and the
 * caller falls back to the CoinGecko balance — never a false 0.
 */
export async function getSkrTokenBalance(
  rpcUrl: string,
  walletAddress: string
): Promise<number | null> {
  const result = await rpcCall<{
    value?: Array<{
      account?: {
        data?: {
          parsed?: {
            info?: {
              tokenAmount?: { uiAmount?: number | null };
            };
          };
        };
      };
    }>;
  }>(rpcUrl, 'getTokenAccountsByOwner', [
    walletAddress,
    { mint: SKR_TOKEN_MINT },
    { encoding: 'jsonParsed' },
  ]);

  if (!result) return null;
  if (!result.value?.length) return 0;
  let total = 0;
  for (const item of result.value) {
    const amt = item.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
    if (typeof amt === 'number' && Number.isFinite(amt)) {
      total += amt;
    }
  }
  return total;
}

export type SgtStatus = 'verified' | 'none' | 'unknown';

export interface SgtCheck {
  status: SgtStatus;
  hasGenesisToken: boolean;
  sgtMintAddress: string | null;
}

export async function checkSeekerGenesisToken(
  rpcUrl: string,
  walletAddress: string
): Promise<SgtCheck> {
  const result = await rpcCall<{
    value?: Array<{
      account?: {
        data?: {
          parsed?: {
            info?: {
              mint?: string;
              tokenAmount?: { amount?: string; decimals?: number };
            };
          };
        };
      };
    }>;
  }>(rpcUrl, 'getTokenAccountsByOwner', [
    walletAddress,
    { programId: TOKEN_2022_PROGRAM_ID },
    { encoding: 'jsonParsed' },
  ]);

  // RPC refused or unreachable: say so, so the app can verify on-device
  // instead of showing a wrong "NO SGT".
  if (!result) return { status: 'unknown', hasGenesisToken: false, sgtMintAddress: null };

  const nftMints = (result.value ?? [])
    .filter((item) => {
      const amt = item.account?.data?.parsed?.info?.tokenAmount;
      return amt?.amount === '1' && amt?.decimals === 0;
    })
    .map((item) => item.account?.data?.parsed?.info?.mint)
    .filter((m): m is string => typeof m === 'string')
    .slice(0, 15);

  if (nftMints.length === 0) {
    return { status: 'none', hasGenesisToken: false, sgtMintAddress: null };
  }

  // Inspect Token-2022 mint extensions for SGT group address
  const mintInfos = await rpcCall<{
    value?: Array<{
      data?: {
        parsed?: {
          info?: {
            extensions?: Array<{
              extension?: string;
              state?: { group?: string; metadataAddress?: string };
            }>;
          };
        };
      };
    } | null>;
  }>(rpcUrl, 'getMultipleAccounts', [nftMints, { encoding: 'jsonParsed' }]);

  if (!mintInfos) return { status: 'unknown', hasGenesisToken: false, sgtMintAddress: null };
  const accounts = mintInfos.value ?? [];
  for (let i = 0; i < accounts.length; i++) {
    const extensions = accounts[i]?.data?.parsed?.info?.extensions ?? [];
    const matchesSgt = extensions.some(
      (ext) =>
        ext.state?.group === SGT_GROUP_ADDRESS ||
        ext.state?.metadataAddress === SGT_GROUP_ADDRESS
    );
    if (matchesSgt) {
      return { status: 'verified', hasGenesisToken: true, sgtMintAddress: nftMints[i] ?? null };
    }
  }

  return { status: 'none', hasGenesisToken: false, sgtMintAddress: null };
}

/**
 * Resolves a .skr domain (built on AllDomains) via public AllDomains API with graceful fallback.
 */
export async function resolveSkrDomain(domain: string): Promise<string | null> {
  const normalized = domain.trim().toLowerCase();
  if (!normalized.endsWith('.skr')) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    const res = await fetch(
      `https://api.alldomains.id/domain/${encodeURIComponent(normalized)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = (await res.json()) as { owner?: string; address?: string };
    const addr = data.owner ?? data.address;
    return typeof addr === 'string' && addr.length >= 32 ? addr : null;
  } catch {
    return null;
  }
}

export async function getPrimarySkrDomain(walletAddress: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    const res = await fetch(
      `https://api.alldomains.id/main-domain/${encodeURIComponent(walletAddress)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = (await res.json()) as { domain?: string; name?: string };
    const name = data.domain ?? data.name;
    return typeof name === 'string' && name.toLowerCase().endsWith('.skr')
      ? name.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
