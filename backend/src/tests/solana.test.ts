import assert from 'node:assert/strict';
import test from 'node:test';
import { getMintAuthorityFlags } from '../solana.js';

const RPC = 'https://rpc.test';

const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const LEGACY_TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SYSTEM = '11111111111111111111111111111111';

function stubFetch(value: unknown, ok = true) {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => ({
    ok,
    json: async () => ({ jsonrpc: '2.0', id: 1, result: { value } }),
  })) as unknown as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

test('revoked authorities on a Token-2022 mint read as disabled', async () => {
  const restore = stubFetch({
    owner: TOKEN_2022,
    data: { parsed: { info: { decimals: 6, mintAuthority: null, freezeAuthority: null } } },
  });
  try {
    const flags = await getMintAuthorityFlags(RPC, 'mint1');
    assert.deepEqual(flags, { mintAuthorityEnabled: false, freezeAuthorityEnabled: false });
  } finally {
    restore();
  }
});

test('live authorities on a legacy SPL mint read as enabled', async () => {
  const restore = stubFetch({
    owner: LEGACY_TOKEN,
    data: {
      parsed: {
        info: {
          decimals: 6,
          mintAuthority: 'SomeAuthority111111111111111111111111111111',
          freezeAuthority: 'AnotherAuthority11111111111111111111111111111',
        },
      },
    },
  });
  try {
    const flags = await getMintAuthorityFlags(RPC, 'mint2');
    assert.deepEqual(flags, { mintAuthorityEnabled: true, freezeAuthorityEnabled: true });
  } finally {
    restore();
  }
});

test('non-mint accounts stay unknown instead of claiming "disabled"', async () => {
  const cases = [
    // A wallet / pool account owned by the system program.
    { owner: SYSTEM, data: { parsed: { info: { lamports: 1 } } } },
    // A token account (ATA): parsed, owned by the token program, no decimals.
    {
      owner: TOKEN_2022,
      data: { parsed: { info: { mint: 'mint3', tokenAmount: { uiAmount: 5 } } } },
    },
  ];
  for (const account of cases) {
    const restore = stubFetch(account);
    try {
      const flags = await getMintAuthorityFlags(RPC, 'acct');
      assert.deepEqual(flags, { mintAuthorityEnabled: null, freezeAuthorityEnabled: null });
    } finally {
      restore();
    }
  }
});

test('RPC failure falls back to unknown so CoinGecko data is kept', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('rpc down');
  }) as unknown as typeof fetch;
  try {
    const flags = await getMintAuthorityFlags(RPC, 'mint4');
    assert.deepEqual(flags, { mintAuthorityEnabled: null, freezeAuthorityEnabled: null });
  } finally {
    globalThis.fetch = original;
  }
});
