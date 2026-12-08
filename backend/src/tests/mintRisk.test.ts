import assert from 'node:assert/strict';
import test from 'node:test';
import { TOKEN_2022_PROGRAM, SPL_TOKEN_PROGRAM, parseMintRiskFlags } from '../mintRisk.js';

function mintAccount(owner: string, info: Record<string, unknown>) {
  return { owner, data: { parsed: { type: 'mint', info } } };
}

test('legacy SPL mint reads authorities and no extensions', () => {
  const flags = parseMintRiskFlags(
    mintAccount(SPL_TOKEN_PROGRAM, {
      decimals: 6,
      supply: '1000000',
      mintAuthority: 'abc',
      freezeAuthority: null,
    })
  );
  assert.equal(flags.tokenProgram, 'spl-token');
  assert.equal(flags.mintAuthorityEnabled, true);
  assert.equal(flags.freezeAuthorityEnabled, false);
  assert.equal(flags.transferFeeBps, null);
  assert.equal(flags.permanentDelegate, false);
});

test('Token-2022 transfer fee is parsed from newerTransferFee', () => {
  const flags = parseMintRiskFlags(
    mintAccount(TOKEN_2022_PROGRAM, {
      decimals: 9,
      supply: '1000',
      mintAuthority: null,
      freezeAuthority: null,
      extensions: [
        {
          extension: 'transferFeeConfig',
          state: {
            transferFeeConfig: {
              newerTransferFee: { epoch: 500, maximumFee: '1000', transferFeeBasisPoints: 250 },
              olderTransferFee: { epoch: 0, maximumFee: '1000', transferFeeBasisPoints: 100 },
            },
          },
        },
      ],
    })
  );
  assert.equal(flags.tokenProgram, 'token-2022');
  assert.equal(flags.transferFeeBps, 250);
});

test('permanent delegate, transfer hook and default-frozen are detected', () => {
  const flags = parseMintRiskFlags(
    mintAccount(TOKEN_2022_PROGRAM, {
      decimals: 6,
      supply: '1',
      mintAuthority: null,
      freezeAuthority: null,
      extensions: [
        { extension: 'permanentDelegate', state: { delegate: 'SomeWallet' } },
        { extension: 'transferHook', state: { programId: 'HookProgram' } },
        { extension: 'defaultAccountState', state: { accountState: 'frozen' } },
        { extension: 'nonTransferable', state: {} },
      ],
    })
  );
  assert.equal(flags.permanentDelegate, true);
  assert.equal(flags.transferHook, true);
  assert.equal(flags.defaultFrozen, true);
  assert.equal(flags.nonTransferable, true);
});

test('defaultAccountState initialised is not flagged as frozen', () => {
  const flags = parseMintRiskFlags(
    mintAccount(TOKEN_2022_PROGRAM, {
      decimals: 6,
      supply: '1',
      mintAuthority: null,
      freezeAuthority: null,
      extensions: [{ extension: 'defaultAccountState', state: { accountState: 'initialized' } }],
    })
  );
  assert.equal(flags.defaultFrozen, false);
});

test('a token account (not a mint) reports nothing but the program', () => {
  const flags = parseMintRiskFlags({
    owner: SPL_TOKEN_PROGRAM,
    data: { parsed: { type: 'account', info: { mint: 'x', owner: 'y', tokenAmount: {} } } },
  });
  assert.equal(flags.tokenProgram, 'spl-token');
  assert.equal(flags.mintAuthorityEnabled, null);
});

test('a system account is not treated as a token', () => {
  const flags = parseMintRiskFlags({ owner: '11111111111111111111111111111111', data: {} });
  assert.equal(flags.tokenProgram, null);
  assert.equal(flags.mintAuthorityEnabled, null);
});
