import test from 'node:test';
import assert from 'node:assert/strict';
import { generators, generatorFor, acceptBackup } from '../src/generators.ts';
import { generate, matchesBackup } from '../src/generate.ts';
import { disclosure } from '../src/permission.ts';

globalThis.CM_BUILD_NETWORK = 'regtest';
const bitcoin = generators[0];
const profile = { version: 1, asset: 'BTC', network: 'regtest', format: 'p2wpkh' };

test('select only reviewed coin profiles before drawing any randomness', (t) => {
  assert.deepEqual(
    generators.map((coin) => coin.profile),
    [
      profile,
      { version: 1, asset: 'XMR', network: 'stagenet', format: 'subaddress' },
      { version: 1, asset: 'ETH', network: 'sepolia', format: 'account' },
      { version: 1, asset: 'ZANO', network: 'testnet', format: 'integrated' },
    ],
  );
  assert.ok(
    Object.isFrozen(generators) && Object.isFrozen(bitcoin) && Object.isFrozen(bitcoin.profile),
  );
  assert.equal(generatorFor(structuredClone(profile)), bitcoin);
  const entropy = t.mock.method(crypto, 'getRandomValues');
  for (const other of [
    undefined,
    null,
    'bitcoin',
    {},
    [],
    Object.create(profile),
    { ...profile, version: 2 },
    { ...profile, asset: 'BCH' },
    { ...profile, network: 'mainnet' },
    { ...profile, format: 'p2tr' },
    { ...profile, key: 'extra' },
    { ...profile, asset: 'ETH', network: 'regtest' },
  ]) {
    assert.throws(() => generate(other));
  }
  assert.equal(entropy.mock.callCount(), 0);
});

test('each selection creates a fresh backup bound to the chosen coin until disclosure', () => {
  const a = generate(profile);
  const b = generate(profile);
  assert.ok(a.words !== b.words && a.receive !== b.receive);
  const selected = acceptBackup(bitcoin, structuredClone(a));
  assert.ok(selected.receive === a.receive && !('words' in selected));
  assert.throws(() => disclosure(selected, false));
  const record = disclosure(selected, true);
  assert.deepEqual(Object.keys(record), ['version', 'asset', 'network', 'format', 'receive']);
  assert.ok(record.receive === a.receive && record.asset === 'BTC');
  for (const change of [
    { network: 'testnet' },
    { asset: 'BCH' },
    { version: 0 },
    { format: 'p2sh' },
    { extra: 1 },
  ]) {
    const other = { ...profile, ...change };
    assert.throws(() => acceptBackup(bitcoin, { ...a, profile: other }));
    assert.throws(() => disclosure({ ...selected, profile: other }, true));
  }
  for (const change of [
    { first: b.first },
    { words: 'invalid' },
    { receive: b.receive },
    { extra: true },
    { profile: null },
  ]) {
    assert.throws(() => acceptBackup(bitcoin, { ...a, ...change }));
  }
  assert.throws(() => acceptBackup({ ...bitcoin }, a));
});

test('the one-time receipt must match the exact phrase and account verified by this worker', () => {
  const a = generate(profile);
  const b = generate(profile);
  assert.ok(matchesBackup(a, structuredClone(a)));
  for (const other of [
    null,
    {},
    profile,
    b,
    { ...a, words: b.words },
    { ...a, receive: b.receive, first: b.first },
    { ...a, extra: true },
  ]) {
    assert.ok(!matchesBackup(a, other));
  }
});
