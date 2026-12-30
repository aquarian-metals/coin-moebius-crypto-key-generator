import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.CM_BUILD_NETWORK = 'mainnet';
const {
  matchesViewKey,
  primaryAddress,
  seedFor,
  spendKeyFor,
  validWords,
  viewKeyFor,
  weekOf,
  wordsFor,
} = await import('../src/zano.ts');
const { createZanoBackup, verifyZanoBackup } = await import('../src/zano-backup.ts');
const { words: wordlist } = await import('../src/zano-words.ts');
const { generators, generatorFor, acceptBackup, isReceiving } =
  await import('../src/generators.ts');
const { generate, matchesBackup } = await import('../src/generate.ts');
const { disclosure } = await import('../src/permission.ts');

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const bytes = (text) => Uint8Array.from(Buffer.from(text, 'hex'));
const six = Array(25).fill('six').join(' ');
const reference = Object.freeze({
  words: six + ' frown',
  auditable: six + ' grace',
  week: 627,
  spendKey: 'f54f61e3b974ad86171ae4944205c7bd0395bd7845899cda8b1fbc5c947bb402',
  viewKey: 'a18715058bbd914959c3a735b2022e9ae1d04452bc1fad9e63c53668b7f57907',
  address:
    'ZxDachPpH6Wc6PU36Se55dPEWd2SjkZQaNRrbCZJQihw2M5YYfeSsogUncHPCHDkG3XYGviMCXoWrNqvUz6QUJyw13Gemoa6u',
});
const published = Object.freeze([
  {
    spendKey: '80b3e96a3eb765332b0fd3e44e0fefa58747a70025bf91aa4a7b758ab6f5590d',
    viewKey: '3e75ffee51eb21b1d6404ddcab5b3aaa49edbfe225e9a893d87074aacae46b09',
    address:
      'ZxDFpn4k7xVYyc9VZ3LphrJbkpc46xfREace5bme1aXiMzKPAHA8jsTWcHSXhv9AdodSaoGXK9Mg7bk3ec4FkQrj357fZPWZX',
  },
  {
    spendKey: '6c225665aadb81ebce41bd94cbc78250aaf62f2636819b1cdcf47d4cbcd2b00d',
    viewKey: '',
    address:
      'ZxBpGz8qdG3SxgBYFKJqxjThPZpjqW1ouK3ZsyZnZCUqQ4Ndc9PiqkdJuEicMXPPSW5JidxK5bye7UYc1hkTHhxc1w4temC2A',
  },
]);

test('the word list is the 1626 words of the list in the Zano source', () => {
  assert.equal(wordlist.length, 1626);
  assert.equal(new Set(wordlist).size, 1626);
  assert.deepEqual([wordlist[0], wordlist[1625]], ['like', 'weary']);
});

test("the recovery phrase and keys match the wallet in Zano's own seed test", () => {
  const seed = seedFor(reference.words);
  const spendKey = spendKeyFor(seed);
  const viewKey = viewKeyFor(spendKey);
  assert.equal(hex(spendKey), reference.spendKey);
  assert.equal(hex(viewKey), reference.viewKey);
  assert.equal(wordsFor(seed, reference.week), reference.words);
  const address = primaryAddress(spendKey, viewKey);
  assert.equal(address, reference.address);
  assert.ok(matchesViewKey(address, viewKey));
  assert.ok(
    verifyZanoBackup({
      words: reference.words,
      receive: reference.address,
      first: reference.address,
      view: reference.viewKey,
    }),
  );
});

test("keys and addresses match the accounts in the tests of Zano's JavaScript library", () => {
  for (const account of published) {
    const viewKey = viewKeyFor(bytes(account.spendKey));
    if (account.viewKey) assert.equal(hex(viewKey), account.viewKey);
    assert.equal(primaryAddress(bytes(account.spendKey), viewKey), account.address);
    assert.ok(account.address.startsWith('Zx') && account.address.length === 97);
  }
});

test('a changed word, order, date, checksum or length is refused', () => {
  const made = createZanoBackup().words;
  const given = made.split(' ');
  assert.ok(validWords(made));
  assert.ok(validWords(reference.words));
  assert.ok(!validWords(reference.auditable));
  assert.ok(!validWords(given.slice(0, 25).join(' ')));
  assert.ok(!validWords([...given, 'like'].join(' ')));
  assert.ok(!validWords([given[1], given[0], ...given.slice(2)].join(' ')));
  assert.ok(!validWords(['lik', ...given.slice(1)].join(' ')));
  assert.ok(!validWords(made.toUpperCase()));
  assert.ok(!validWords(made + ' '));
  const otherDate = wordlist[(wordlist.indexOf(given[24]) + 1) % 800];
  assert.ok(!validWords([...given.slice(0, 24), otherDate, given[25]].join(' ')));
  const otherSum = wordlist[(wordlist.indexOf(given[25]) + 2) % 1626];
  assert.ok(!validWords([...given.slice(0, 25), otherSum].join(' ')));
  assert.ok(!validWords([...given.slice(0, 24), wordlist[800], given[25]].join(' ')));
});

test('the date word counts weeks from the start of Zano and stops at its limit', () => {
  assert.equal(weekOf(1543622400000), 0);
  assert.equal(weekOf((1543622400 + 604800) * 1000 - 1), 0);
  assert.equal(weekOf((1543622400 + 604800) * 1000), 1);
  assert.equal(weekOf(Date.UTC(2026, 11, 30)), 421);
  for (const time of [0, 1543622399000, (1543622400 + 604800 * 800) * 1000, NaN])
    assert.throws(() => weekOf(time));
  const seed = seedFor(reference.words);
  for (const week of [-1, 800, 1.5, NaN]) assert.throws(() => wordsFor(seed, week));
});

test('viewing details that do not belong together are refused', () => {
  const other = createZanoBackup();
  assert.ok(!matchesViewKey(reference.address, bytes(other.view)));
  assert.ok(!matchesViewKey(reference.address.slice(0, -1) + 'v', bytes(reference.viewKey)));
  assert.ok(!matchesViewKey('i' + reference.address, bytes(reference.viewKey)));
  assert.ok(!verifyZanoBackup({ ...other, view: reference.viewKey }));
  assert.ok(!verifyZanoBackup({ ...other, first: reference.address }));
  assert.ok(!verifyZanoBackup({ ...other, receive: reference.address }));
  assert.ok(!verifyZanoBackup({ words: other.words, receive: other.receive, first: other.first }));
});

test('new backups are valid, different each time and restore to the same wallet', () => {
  const made = Array.from({ length: 25 }, () => createZanoBackup());
  for (const backup of made) {
    assert.equal(backup.words.split(' ').length, 26);
    assert.ok(validWords(backup.words) && verifyZanoBackup(backup));
    assert.ok(backup.receive.startsWith('Zx') && backup.receive.length === 97);
    assert.equal(backup.first, backup.receive);
    const spendKey = spendKeyFor(seedFor(backup.words));
    assert.equal(primaryAddress(spendKey, viewKeyFor(spendKey)), backup.receive);
  }
  for (const field of ['words', 'receive', 'view'])
    assert.equal(new Set(made.map((backup) => backup[field])).size, made.length);
});

test('the generator makes, checks and hands over a Zano wallet with its view key', () => {
  const profile = { version: 1, asset: 'ZANO', network: 'mainnet', format: 'integrated' };
  const coin = generatorFor(structuredClone(profile));
  assert.equal(coin.id, 'zano');
  assert.equal(
    coin.saved('Bookshop'),
    'We save your Zano address and private view key. Anyone with both can see the amount of every past and future payment to this wallet, including payments outside your store. These details can’t be used to spend your coins.',
  );
  assert.throws(() => generatorFor({ ...profile, network: 'testnet' }));
  const backup = generate(profile);
  assert.deepEqual(Object.keys(backup).sort(), ['first', 'profile', 'receive', 'view', 'words']);
  assert.ok(matchesBackup(backup, structuredClone(backup)));
  const { view, ...withoutView } = backup;
  assert.ok(!matchesBackup(backup, withoutView));
  assert.ok(!matchesBackup(backup, { ...backup, view: reference.viewKey }));
  const details = acceptBackup(coin, structuredClone(backup));
  assert.deepEqual(details, { profile, receive: backup.receive, first: backup.first, view });
  assert.ok(Object.isFrozen(details) && !('words' in details));
  assert.throws(() => acceptBackup(coin, withoutView));
  assert.throws(() => acceptBackup(coin, { ...backup, view: reference.viewKey }));
  assert.throws(() => acceptBackup(coin, { ...backup, first: reference.address }));
  assert.throws(() => acceptBackup(coin, { ...backup, extra: 1 }));
  assert.ok(isReceiving(details));
  assert.ok(!isReceiving({ ...details, view: reference.viewKey }));
  assert.ok(!isReceiving({ profile, receive: backup.receive, first: backup.first }));
  assert.throws(() => disclosure(details, false));
  assert.deepEqual(disclosure(details, true), { ...profile, receive: backup.receive, view });
  const monero = generators[1];
  assert.ok(!monero.validReceiving(backup.receive, backup.first, view));
  assert.throws(() => acceptBackup(monero, backup));
});

test('the same random bytes always give the same wallet, and no randomness gives none', (t) => {
  const fixed = t.mock.method(globalThis.crypto, 'getRandomValues', (filled) => {
    for (let i = 0; i < filled.length; i++) filled[i] = i + 1;
    return filled;
  });
  assert.deepEqual(createZanoBackup(), createZanoBackup());
  fixed.mock.restore();
  t.mock.method(globalThis.crypto, 'getRandomValues', () => {
    throw new Error('No randomness');
  });
  assert.throws(() => createZanoBackup(), /No randomness/);
});
