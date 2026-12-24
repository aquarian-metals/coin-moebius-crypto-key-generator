import { createHash } from 'node:crypto';
globalThis.CM_BUILD_NETWORK = 'regtest';
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { verifyBackup } from '../src/bitcoin-backup.ts';
import { bitcoin, addressAt } from '../src/bitcoin.ts';
import { generate } from '../src/generate.ts';
const createBackup = () => generate(bitcoin.profile);
import { disclosure } from '../src/permission.ts';
import { isReceiving } from '../src/generators.ts';

test('disposable backups are valid, distinct and scoped to native SegWit on regtest', () => {
  const a = createBackup();
  const b = createBackup();
  assert.ok(a.words.split(' ').length === 12 && validateMnemonic(a.words, wordlist));
  assert.ok(a.words !== b.words && a.first !== b.first && a.receive !== b.receive);
  assert.ok(isReceiving(a) && isReceiving(b));
  assert.ok(addressAt(a.receive, 0) === a.first);
  assert.ok(addressAt(a.receive, 1) !== a.first);
  for (const n of [-1, 1.2, 2 ** 31, NaN]) assert.throws(() => addressAt(a.receive, n));
  for (const s of ['xpub', 'tprv', 'not a key']) assert.throws(() => addressAt(s, 0));
});

test('secure random failure never returns an account', (t) => {
  t.mock.method(globalThis.crypto, 'getRandomValues', () => {
    throw new Error('No randomness');
  });
  assert.throws(() => createBackup(), /No randomness/);
});

test('reject changes, extra material cannot enter the public record', () => {
  const a = createBackup();
  const b = createBackup();
  assert.throws(() => disclosure(a, false));
  assert.throws(() => disclosure({ ...a, first: b.first }, true));
  assert.throws(() => disclosure({ ...a, first: '' }, true));
  assert.throws(() => disclosure({ ...a, receive: 'tprv' }, true));
  assert.ok(!isReceiving({ ...a, first: 'bc1q' + a.first.slice(6) }));
  const out = disclosure({ ...a, extra: 'rejected' }, true);
  assert.deepEqual(Object.keys(out), ['version', 'asset', 'network', 'format', 'receive']);
  assert.ok(
    out.network === 'regtest' &&
      out.format === 'p2wpkh' &&
      out.asset === 'BTC' &&
      out.receive === a.receive,
  );
  assert.ok(!JSON.stringify(out).includes(a.words));
});

test('reject a valid address paired with a different branch', () => {
  const a = createBackup(),
    b = createBackup();
  assert.throws(() =>
    disclosure({ profile: bitcoin.profile, receive: b.receive, first: a.first }, true),
  );
  const damaged = a.receive.slice(0, -1) + (a.receive.endsWith('1') ? '2' : '1');
  assert.throws(() =>
    disclosure({ profile: bitcoin.profile, receive: damaged, first: a.first }, true),
  );
});

test('generation and disclosure require a regtest build', () => {
  const a = createBackup();
  try {
    for (const mode of [undefined, 'production', 'mainnet', 'testnet']) {
      globalThis.CM_BUILD_NETWORK = mode;
      assert.throws(() => createBackup(), /regtest/);
      assert.throws(() => disclosure(a, true), /regtest/);
    }
  } finally {
    globalThis.CM_BUILD_NETWORK = 'regtest';
  }
});

test('regtest branch matches an independent embit vector', (t) => {
  t.mock.method(globalThis.crypto, 'getRandomValues', (bytes) => {
    for (let i = 0; i < bytes.length; i++) bytes[i] = i;
    return bytes;
  });
  const { receive, first } = createBackup();
  assert.equal(
    createHash('sha256').update(receive).digest('hex'),
    'f89ff3ec30c40432235a83a852abad72539d4d80fc2353361d8e380b2b78d3ab',
  );
  assert.equal(first, 'bcrt1q2cec2gekurckshaypcpwklk35ft5s0f9ly0u50');
  assert.equal(addressAt(receive, 1), 'bcrt1qhc4ld6087mmeh0uu9k7yy52nlv9gzkl42xsgfp');
  assert.equal(addressAt(receive, 20), 'bcrt1qz56gre23z8zhs5jkxz7lq5apa3ax3748948sg2');
  assert.equal(addressAt(receive, 1021), 'bcrt1qlu9a2h0hxdec45xh25zxmg3qq7tauz47gcu4j8');
});

test('three different random positions have one correct choice each, including repeated words', async () => {
  const { questions } = await import('../src/backup.ts');
  const words = Array.from({ length: 12 }, (_, i) => wordlist[i % 7]);
  const all = new Set();
  for (let i = 0; i < 128; i++) {
    const quiz = questions(words.join(' '), bitcoin.wordCount, bitcoin.words);
    assert.equal(quiz.length, 3);
    assert.equal(new Set(quiz.map((q) => q.position)).size, 3);
    for (const item of quiz) {
      assert.equal(item.answer, words[item.position - 1]);
      assert.equal(item.choices.length, 3);
      assert.equal(new Set(item.choices).size, 3);
      assert.equal(item.choices.filter((word) => words.includes(word)).length, 1);
      assert.ok(item.choices.includes(item.answer));
      all.add(item.position);
    }
  }
  assert.equal(all.size, 12);
  assert.throws(() => questions('missing', bitcoin.wordCount, bitcoin.words));
});

test('reject mixed recovery words and public details before the worker releases them', () => {
  const a = createBackup();
  const b = createBackup();
  assert.equal(verifyBackup(a), true);
  assert.equal(verifyBackup({ ...a, words: b.words }), false);
  assert.equal(verifyBackup({ ...a, receive: b.receive }), false);
  assert.equal(verifyBackup({ ...a, first: b.first }), false);
  assert.equal(verifyBackup({ ...a, words: '' }), false);
});
