import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.CM_BUILD_NETWORK = 'mainnet';
const { addressAt, matchesViewKey, primaryAddress, spendKeyFor, validWords, viewKeyFor, wordsFor } =
  await import('../src/monero.ts');
const { createMoneroBackup, verifyMoneroBackup } = await import('../src/monero-backup.ts');
const { words: wordlist } = await import('../src/monero-words.ts');
const { generators, generatorFor, acceptBackup, isReceiving } =
  await import('../src/generators.ts');
const { generate, matchesBackup } = await import('../src/generate.ts');
const { disclosure } = await import('../src/permission.ts');

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const reference = Object.freeze({
  words:
    'velvet lymph giddy number token physics poetry unquoted nibs useful sabotage limits benches lifestyle eden nitrogen anvil fewest avoid batch vials washing fences goat unquoted',
  spendKey: '148d78d2aba7dbca5cd8f6abcfb0b3c009ffbdbea1ff373d50ed94d78286640e',
  viewKey: '49774391fa5e8d249fc2c5b45dadef13534bf2483dede880dac88f061e809100',
  address:
    '42ey1afDFnn4886T7196doS9GPMzexD9gXpsZJDwVjeRVdFCSoHnv7KPbBeGpzJBzHRCAs9UxqeoyFQMYbqSWYTfJJQAWDm',
  first:
    '84QRUYawRNrU3NN1VpFRndSukeyEb3Xpv8qZjjsoJZnTYpDYceuUTpog13D7qPxpviS7J29bSgSkR11hFFoXWk2yNdsR9WF',
  at999:
    '8BQKgTSSqJjP14AKnZUBwnXWj46MuNmLvHfPTpmry52DbfNjjHVvHUk4mczU8nj8yZ57zBhksTJ8kM5xKeJXw55kCMVqyG7',
});

test('the word list is the 1626 words of the Monero English list', () => {
  assert.equal(wordlist.length, 1626);
  assert.equal(new Set(wordlist.map((word) => word.slice(0, 3))).size, 1626);
  assert.deepEqual([wordlist[0], wordlist[1625]], ['abbey', 'zoom']);
});

test("the recovery phrase, keys and addresses match the Monero project's own test wallet", () => {
  const spendKey = spendKeyFor(reference.words);
  const viewKey = viewKeyFor(spendKey);
  assert.equal(hex(spendKey), reference.spendKey);
  assert.equal(hex(viewKey), reference.viewKey);
  assert.equal(wordsFor(spendKey), reference.words);
  const address = primaryAddress(spendKey, viewKey);
  assert.equal(address, reference.address);
  assert.equal(addressAt(address, viewKey, 1), reference.first);
  assert.equal(addressAt(address, viewKey, 999), reference.at999);
  assert.ok(matchesViewKey(address, viewKey));
  assert.ok(
    verifyMoneroBackup({
      words: reference.words,
      receive: reference.address,
      view: reference.viewKey,
      first: reference.first,
    }),
  );
});

test('a changed word, order, checksum or length is refused', () => {
  const given = reference.words.split(' ');
  assert.ok(validWords(reference.words));
  assert.ok(!validWords(given.slice(0, 24).join(' ')));
  assert.ok(!validWords([...given.slice(0, 24), 'abbey'].join(' ')));
  assert.ok(!validWords([given[1], given[0], ...given.slice(2)].join(' ')));
  assert.ok(!validWords(['velve', ...given.slice(1)].join(' ')));
  assert.ok(!validWords(reference.words.toUpperCase()));
  assert.ok(!validWords(reference.words + ' '));
});

test('viewing details that do not belong together are refused', () => {
  const other = createMoneroBackup();
  const otherView = Buffer.from(other.view, 'hex');
  assert.ok(!matchesViewKey(reference.address, otherView));
  assert.throws(() => addressAt(reference.address, otherView, 1));
  assert.throws(() => addressAt(reference.first, Buffer.from(reference.viewKey, 'hex'), 1));
  for (const index of [0, -1, 1.5, 2 ** 32, NaN])
    assert.throws(() => addressAt(reference.address, Buffer.from(reference.viewKey, 'hex'), index));
  assert.ok(!verifyMoneroBackup({ ...other, view: reference.viewKey }));
  assert.ok(!verifyMoneroBackup({ ...other, first: reference.first }));
  assert.ok(!verifyMoneroBackup({ ...other, receive: reference.address }));
  assert.ok(
    !verifyMoneroBackup({ words: other.words, receive: other.receive, first: other.first }),
  );
});

test('new backups are valid, different each time and restore to the same wallet', () => {
  const made = Array.from({ length: 25 }, () => createMoneroBackup());
  for (const backup of made) {
    assert.equal(backup.words.split(' ').length, 25);
    assert.ok(validWords(backup.words) && verifyMoneroBackup(backup));
    assert.ok(backup.receive.startsWith('4') && backup.receive.length === 95);
    assert.ok(backup.first.startsWith('8') && backup.first.length === 95);
    const spendKey = spendKeyFor(backup.words);
    assert.equal(primaryAddress(spendKey, viewKeyFor(spendKey)), backup.receive);
  }
  for (const field of ['words', 'receive', 'view', 'first'])
    assert.equal(new Set(made.map((backup) => backup[field])).size, made.length);
});

test('the generator makes, checks and hands over a Monero wallet with its view key', () => {
  const profile = { version: 1, asset: 'XMR', network: 'mainnet', format: 'subaddress' };
  const coin = generatorFor(structuredClone(profile));
  assert.equal(coin.id, 'monero');
  assert.equal(
    coin.saved('Bookshop'),
    'We save your Monero main address and private view key. Anyone with both can see the amount of every past and future payment to this wallet, including payments outside your store. These details can’t be used to spend your Monero.',
  );
  assert.throws(() => generatorFor({ ...profile, network: 'stagenet' }));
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
  assert.throws(() => acceptBackup(coin, { ...backup, extra: 1 }));
  assert.ok(isReceiving(details));
  assert.ok(!isReceiving({ ...details, view: reference.viewKey }));
  assert.ok(!isReceiving({ profile, receive: backup.receive, first: backup.first }));
  assert.throws(() => disclosure(details, false));
  assert.deepEqual(disclosure(details, true), { ...profile, receive: backup.receive, view });
  const bitcoin = generators[0];
  assert.ok(!bitcoin.validReceiving(backup.receive, backup.first));
  assert.throws(() => acceptBackup(bitcoin, backup));
});

test('the same random bytes always give the same wallet, and no randomness gives none', (t) => {
  const fixed = t.mock.method(globalThis.crypto, 'getRandomValues', (bytes) => {
    for (let i = 0; i < bytes.length; i++) bytes[i] = i + 1;
    return bytes;
  });
  assert.deepEqual(createMoneroBackup(), createMoneroBackup());
  fixed.mock.restore();
  t.mock.method(globalThis.crypto, 'getRandomValues', () => {
    throw new Error('No randomness');
  });
  assert.throws(() => createMoneroBackup(), /No randomness/);
});
