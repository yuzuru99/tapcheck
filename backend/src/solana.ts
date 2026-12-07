export const SKR_TOKEN_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

interface RpcResponse<T> {
  result?: T;
  error?: { message?: string };
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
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

export async function getSkrTokenBalance(rpcUrl: string, walletAddress: string): Promise<number> {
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

  if (!result?.value?.length) return 0;
  let total = 0;
  for (const item of result.value) {
    const amt = item.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
    if (typeof amt === 'number' && Number.isFinite(amt)) {
      total += amt;
    }
  }
  return total;
}

export async function checkSeekerGenesisToken(
  rpcUrl: string,
  walletAddress: string
): Promise<{ hasGenesisToken: boolean; sgtMintAddress: string | null }> {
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

  const nftMints = (result?.value ?? [])
    .filter((item) => {
      const amt = item.account?.data?.parsed?.info?.tokenAmount;
      return amt?.amount === '1' && amt?.decimals === 0;
    })
    .map((item) => item.account?.data?.parsed?.info?.mint)
    .filter((m): m is string => typeof m === 'string')
    .slice(0, 15);

  if (nftMints.length === 0) {
    return { hasGenesisToken: false, sgtMintAddress: null };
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

  const accounts = mintInfos?.value ?? [];
  for (let i = 0; i < accounts.length; i++) {
    const extensions = accounts[i]?.data?.parsed?.info?.extensions ?? [];
    const matchesSgt = extensions.some(
      (ext) =>
        ext.state?.group === SGT_GROUP_ADDRESS ||
        ext.state?.metadataAddress === SGT_GROUP_ADDRESS
    );
    if (matchesSgt) {
      return { hasGenesisToken: true, sgtMintAddress: nftMints[i] ?? null };
    }
  }

  return { hasGenesisToken: false, sgtMintAddress: null };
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
