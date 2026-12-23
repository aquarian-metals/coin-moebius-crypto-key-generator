import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../tools/build.mjs';
import { approvedRelease } from '../tools/release.mjs';

globalThis.CM_BUILD_NETWORK = 'mainnet';
const { bitcoin, addressAt } = await import('../src/bitcoin.ts');
const { generate } = await import('../src/generate.ts');
const { disclosure } = await import('../src/permission.ts');

test('the mainnet account matches the first BIP84 external addresses', (t) => {
  t.mock.method(crypto, 'getRandomValues', (out) => out.fill(0));
  const account = generate(bitcoin.profile);
  assert.ok(account.receive.startsWith('xpub'));
  assert.equal(account.first, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
  assert.equal(addressAt(account.receive, 1), 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g');
  assert.equal(
    new Set(Array.from({ length: 20 }, (_, i) => addressAt(account.receive, i))).size,
    20,
  );
  assert.throws(() => generate({ ...bitcoin.profile, network: 'regtest' }));
  assert.throws(() => disclosure(account, false));
  const out = disclosure(account, true);
  assert.deepEqual(Object.keys(out).sort(), ['asset', 'format', 'network', 'receive', 'version']);
  assert.equal(out.network, 'mainnet');
  for (const i of [-1, 0.5, 2 ** 31]) assert.throws(() => addressAt(account.receive, i));
});
test('each build has its own reviewed page and refuses the other network', async () => {
  const live = await approvedRelease(undefined, 'mainnet');
  const offline = await assemble('mainnet');
  assert.ok(offline.html === live.html.toString());
  assert.ok(offline.html.includes('<title>Coin Moebius Crypto Key Generator</title>'));
  assert.ok(!offline.html.includes('class="tag"') && !offline.html.includes('>Test mode<'));
  assert.ok(offline.manifest.policy.includes("connect-src 'none'"));
  await assert.rejects(approvedRelease('dist/index.html', 'mainnet'));
  await assert.rejects(approvedRelease('dist/mainnet/index.html', 'regtest'));
});
