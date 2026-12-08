/**
 * Token-2022 / SPL mint risk flags parsed from `getAccountInfo` (jsonParsed).
 *
 * Kept pure so it can be unit-tested against real RPC shapes: Token-2022 puts
 * extra behaviour (transfer fees, permanent delegate, transfer hooks, frozen
 * defaults) in an `extensions` array that the memecoin model must see.
 */

export const SPL_TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export interface MintRiskFlags {
  tokenProgram: 'spl-token' | 'token-2022' | null;
  mintAuthorityEnabled: boolean | null;
  freezeAuthorityEnabled: boolean | null;
  transferFeeBps: number | null;
  permanentDelegate: boolean;
  transferHook: boolean;
  defaultFrozen: boolean;
  nonTransferable: boolean;
  closeMintAuthority: boolean;
  decimals: number | null;
  supplyRaw: number | null;
}

export const EMPTY_MINT_FLAGS: MintRiskFlags = {
  tokenProgram: null,
  mintAuthorityEnabled: null,
  freezeAuthorityEnabled: null,
  transferFeeBps: null,
  permanentDelegate: false,
  transferHook: false,
  defaultFrozen: false,
  nonTransferable: false,
  closeMintAuthority: false,
  decimals: null,
  supplyRaw: null,
};

interface ParsedAccountValue {
  owner?: string;
  data?: { parsed?: { info?: Record<string, unknown> } };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Walks an extension state object looking for the first numeric field whose key
 * matches. JsonParsed shapes differ between token-program versions, so key-name
 * matching is more durable than a fixed path.
 */
export function findNumericField(value: unknown, keyPattern: RegExp, depth = 0): number | null {
  if (depth > 6 || value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findNumericField(item, keyPattern, depth + 1);
      if (hit !== null) return hit;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  for (const [key, child] of Object.entries(record)) {
    if (keyPattern.test(key)) {
      const num = typeof child === 'number' ? child : typeof child === 'string' ? Number(child) : NaN;
      if (Number.isFinite(num)) return num;
    }
    const nested = findNumericField(child, keyPattern, depth + 1);
    if (nested !== null) return nested;
  }
  return null;
}

/** Parses one mint account (jsonParsed `value`) into risk flags. */
export function parseMintRiskFlags(account: unknown): MintRiskFlags {
  const value = asRecord(account) as ParsedAccountValue | null;
  if (!value?.owner) return { ...EMPTY_MINT_FLAGS };

  const tokenProgram =
    value.owner === TOKEN_2022_PROGRAM
      ? ('token-2022' as const)
      : value.owner === SPL_TOKEN_PROGRAM
        ? ('spl-token' as const)
        : null;
  if (!tokenProgram) return { ...EMPTY_MINT_FLAGS };

  const info = asRecord(value.data?.parsed?.info);
  if (!info || typeof info.decimals !== 'number') {
    // Token accounts (ATAs, vaults) and group accounts are not mints.
    return { ...EMPTY_MINT_FLAGS, tokenProgram };
  }

  const extensions = Array.isArray(info.extensions)
    ? (info.extensions as Array<Record<string, unknown>>)
    : [];
  const names = extensions.map((ext) => String(ext.extension ?? ''));
  const stateOf = (name: string) =>
    asRecord(extensions.find((ext) => String(ext.extension ?? '') === name)?.state);

  const has = (name: string) => names.includes(name);

  // Transfer fee: prefer the newer config, fall back to any basis-points field.
  const feeState = stateOf('transferFeeConfig');
  const newer = asRecord(asRecord(feeState?.transferFeeConfig)?.newerTransferFee);
  const older = asRecord(asRecord(feeState?.transferFeeConfig)?.olderTransferFee);
  const basisPoints =
    (typeof newer?.transferFeeBasisPoints === 'number' ? newer.transferFeeBasisPoints : null) ??
    (typeof older?.transferFeeBasisPoints === 'number' ? older.transferFeeBasisPoints : null) ??
    findNumericField(feeState, /transferFeeBasisPoints/i);

  // AccountState enum: 0 uninitialised, 1 initialised, 2 frozen.
  const dashState = stateOf('defaultAccountState');
  const rawState = dashState?.accountState ?? dashState?.state;
  const defaultFrozen =
    has('defaultAccountState') &&
    (typeof rawState === 'number' ? rawState === 2 : /frozen/i.test(String(rawState ?? '')));

  return {
    tokenProgram,
    mintAuthorityEnabled: info.mintAuthority != null,
    freezeAuthorityEnabled: info.freezeAuthority != null,
    transferFeeBps: typeof basisPoints === 'number' ? basisPoints : null,
    permanentDelegate: has('permanentDelegate'),
    transferHook: has('transferHook'),
    defaultFrozen,
    nonTransferable: has('nonTransferable'),
    closeMintAuthority: has('mintCloseAuthority'),
    decimals: typeof info.decimals === 'number' ? info.decimals : null,
    supplyRaw: typeof info.supply === 'number' ? info.supply : Number(info.supply ?? NaN) || null,
  };
}
