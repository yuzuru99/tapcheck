import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FALLBACK_RPCS,
  SGT_GROUP_ADDRESS,
  SKR_TOKEN_MINT,
  checkSeekerGenesisToken,
  getSkrTokenBalance,
  rpcCandidates,
} from '../solana.js';
import { resolveSkrBalance } from '../worker.js';

const WALLET = '8yU2ZtqvHn7fGzZK3c4wBnqLgQ7rS9v5W2xY1aBcxF7G';
const RPC = 'https://rpc.example';

const indexedRefusal = () =>
  Response.json({
    jsonrpc: '2.0',
    id: 1,
    error: { code: -32602, message: 'Indexed requests require a personal token.' },
  });

test('every distinct fallback is tried, without repeating the configured RPC', () => {
  assert.deepEqual(rpcCandidates(RPC), [RPC, ...FALLBACK_RPCS]);
  // The production default is itself the first fallback: it must not be tried twice.
  assert.deepEqual(rpcCandidates(FALLBACK_RPCS[0]!), FALLBACK_RPCS);
  assert.ok(FALLBACK_RPCS.length >= 2, 'one flaky keyless endpoint is not a fallback');
});

test('SGT is "unknown", not "none", when every RPC refuses the indexed call', async (t) => {
  const tried: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    tried.push(String(input));
    return indexedRefusal();
  });

  const sgt = await checkSeekerGenesisToken(RPC, WALLET);
  assert.equal(sgt.status, 'unknown');
  assert.equal(sgt.hasGenesisToken, false);
  assert.deepEqual(tried, rpcCandidates(RPC));
});

test('SGT is verified through the group-member extension when the RPC answers', async (t) => {
  const SGT_MINT = 'SgtMint1111111111111111111111111111111111111';
  t.mock.method(globalThis, 'fetch', async (_input: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { method: string };
    if (body.method === 'getTokenAccountsByOwner') {
      return Response.json({
        jsonrpc: '2.0',
        id: 1,
        result: {
          value: [
            { account: { data: { parsed: { info: { mint: SGT_MINT, tokenAmount: { amount: '1', decimals: 0 } } } } } },
          ],
        },
      });
    }
    return Response.json({
      jsonrpc: '2.0',
      id: 1,
      result: {
        value: [
          {
            data: {
              parsed: {
                info: {
                  extensions: [
                    { extension: 'tokenGroupMember', state: { group: SGT_GROUP_ADDRESS, memberNumber: 1 } },
                  ],
                },
              },
            },
          },
        ],
      },
    });
  });

  const sgt = await checkSeekerGenesisToken(RPC, WALLET);
  assert.deepEqual(sgt, { status: 'verified', hasGenesisToken: true, sgtMintAddress: SGT_MINT });
});

test('a wallet whose RPC answer holds no NFTs is "none"', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ jsonrpc: '2.0', id: 1, result: { value: [] } })
  );
  const sgt = await checkSeekerGenesisToken(RPC, WALLET);
  assert.equal(sgt.status, 'none');
});

test('SKR balance is null (unknown) when the RPC refuses, and the CoinGecko row fills it', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => indexedRefusal());
  const rpcBalance = await getSkrTokenBalance(RPC, WALLET);
  assert.equal(rpcBalance, null);

  const holdings = [
    { address: 'So11111111111111111111111111111111111111112', balance: '0.0999' },
    { address: SKR_TOKEN_MINT, balance: '70.594223' },
  ];
  assert.equal(resolveSkrBalance(rpcBalance, holdings), 70.594223);
  assert.equal(resolveSkrBalance(null, []), 0);
  // A real chain read always wins over the indexer.
  assert.equal(resolveSkrBalance(12, holdings), 12);
});
