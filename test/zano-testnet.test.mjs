import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.CM_BUILD_NETWORK = 'regtest';
const { generatorFor } = await import('../src/generators.ts');
const { generate } = await import('../src/generate.ts');

test('the test build offers Zano on testnet only', () => {
  const profile = { version: 1, asset: 'ZANO', network: 'testnet', format: 'integrated' };
  assert.equal(generatorFor(profile).id, 'zano');
  assert.throws(() => generatorFor({ ...profile, network: 'mainnet' }));
  const backup = generate(profile);
  assert.deepEqual(backup.profile, profile);
  assert.ok(backup.receive.startsWith('Zx') && backup.first === backup.receive);
});
