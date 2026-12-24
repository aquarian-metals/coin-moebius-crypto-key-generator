import test from 'node:test';
import assert from 'node:assert/strict';
import { base58xmr } from '@scure/base';

globalThis.CM_BUILD_NETWORK = 'regtest';
const { addressAt, primaryAddress, spendKeyFor, viewKeyFor } = await import('../src/monero.ts');
const { generatorFor } = await import('../src/generators.ts');
const { generate } = await import('../src/generate.ts');

const words =
  'velvet lymph giddy number token physics poetry unquoted nibs useful sabotage limits benches lifestyle eden nitrogen anvil fewest avoid batch vials washing fences goat unquoted';
const mainnet = Object.freeze({
  address:
    '42ey1afDFnn4886T7196doS9GPMzexD9gXpsZJDwVjeRVdFCSoHnv7KPbBeGpzJBzHRCAs9UxqeoyFQMYbqSWYTfJJQAWDm',
  first:
    '84QRUYawRNrU3NN1VpFRndSukeyEb3Xpv8qZjjsoJZnTYpDYceuUTpog13D7qPxpviS7J29bSgSkR11hFFoXWk2yNdsR9WF',
});
const keys = (address) => Buffer.from(base58xmr.decode(address).subarray(1, 65)).toString('hex');

test('the test build makes Monero stagenet addresses from the same keys', () => {
  const spendKey = spendKeyFor(words);
  const viewKey = viewKeyFor(spendKey);
  const address = primaryAddress(spendKey, viewKey);
  const first = addressAt(address, viewKey, 1);
  assert.equal(base58xmr.decode(address)[0], 24);
  assert.equal(base58xmr.decode(first)[0], 36);
  assert.ok(address.startsWith('5') && first.startsWith('7'));
  assert.equal(keys(address), keys(mainnet.address));
  assert.equal(keys(first), keys(mainnet.first));
  assert.throws(() => addressAt(mainnet.address, viewKey, 1));
});

test('the test build offers Monero on stagenet only', () => {
  const profile = { version: 1, asset: 'XMR', network: 'stagenet', format: 'subaddress' };
  assert.equal(generatorFor(profile).id, 'monero');
  assert.throws(() => generatorFor({ ...profile, network: 'mainnet' }));
  const backup = generate(profile);
  assert.ok(backup.receive.startsWith('5') && backup.first.startsWith('7'));
});
