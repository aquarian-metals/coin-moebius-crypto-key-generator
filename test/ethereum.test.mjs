globalThis.CM_BUILD_NETWORK = 'regtest';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { addressFor, verifyEthereumBackup } from '../src/ethereum-backup.ts';
import { ethereum, validAddress } from '../src/ethereum.ts';
import { generate, matchesBackup } from '../src/generate.ts';
import { acceptBackup, generatorFor, isReceiving } from '../src/generators.ts';
import { disclosure } from '../src/permission.ts';

const profile = { version: 1, asset: 'ETH', network: 'sepolia', format: 'account' };
const createBackup = () => generate(profile);

test('recovery words open the first Ethereum account that wallets show', () => {
  for (const [words, address] of [
    [
      'test test test test test test test test test test test junk',
      '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    ],
    [
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
      '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
    ],
  ]) {
    const seed = mnemonicToSeedSync(words, '');
    assert.equal(addressFor(seed), address);
    assert.ok(verifyEthereumBackup({ words, receive: address, first: address }));
    assert.ok(!verifyEthereumBackup({ words, receive: address.toLowerCase(), first: address }));
  }
});

test('an address is accepted only in the mixed-case form that guards against typing mistakes', () => {
  const address = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359';
  assert.ok(validAddress(address));
  for (const other of [
    address.toLowerCase(),
    '0x' + address.slice(2).toUpperCase(),
    address.replace('fB69', 'Fb69'),
    address.slice(0, -1),
    address + '0',
    address.slice(2),
    '0x' + '0'.repeat(40),
    '',
  ])
    assert.ok(!validAddress(other));
});

test('disposable backups are valid, distinct and scoped to an Ethereum account on Sepolia', () => {
  assert.equal(generatorFor(structuredClone(profile)), ethereum);
  assert.ok(Object.isFrozen(ethereum) && Object.isFrozen(ethereum.profile));
  const a = createBackup();
  const b = createBackup();
  assert.deepEqual(Object.keys(a), ['profile', 'words', 'receive', 'first']);
  assert.ok(a.words.split(' ').length === 12 && validateMnemonic(a.words, wordlist));
  assert.ok(a.words !== b.words && a.receive !== b.receive);
  assert.ok(a.receive === a.first && validAddress(a.receive));
  assert.ok(isReceiving(a) && isReceiving(b));
  assert.ok(matchesBackup(a, structuredClone(a)) && !matchesBackup(a, b));
  for (const other of [
    { ...profile, network: 'mainnet' },
    { ...profile, network: 'regtest' },
    { ...profile, format: 'p2wpkh' },
    { ...profile, asset: 'USDC' },
    { ...profile, version: 2 },
  ])
    assert.throws(() => generate(other));
});

test('secure random failure never returns an Ethereum account', (t) => {
  t.mock.method(globalThis.crypto, 'getRandomValues', () => {
    throw new Error('No randomness');
  });
  assert.throws(() => createBackup(), /No randomness/);
});

test('only the receiving address enters the public record, and changes are refused', () => {
  const a = createBackup();
  const b = createBackup();
  const selected = acceptBackup(ethereum, structuredClone(a));
  assert.ok(selected.receive === a.receive && !('words' in selected));
  assert.throws(() => disclosure(selected, false));
  assert.deepEqual(disclosure(selected, true), { ...profile, receive: a.receive });
  for (const change of [
    { first: b.first },
    { receive: b.receive },
    { receive: a.receive.toLowerCase(), first: a.first.toLowerCase() },
    { words: 'invalid' },
    { view: '00'.repeat(32) },
    { extra: true },
    { profile: { ...profile, network: 'mainnet' } },
  ])
    assert.throws(() => acceptBackup(ethereum, { ...a, ...change }));
  assert.throws(() => disclosure({ ...selected, first: b.first }, true));
  assert.ok(!isReceiving({ ...a, view: '00'.repeat(32) }));
});
