import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { assemble } from '../tools/build.mjs';
import { start } from '../tools/serve.mjs';

test('only explicitly selected reviewed networks produce an artifact', async () => {
  for (const network of [undefined, 'testnet', 'bitcoin', 'production'])
    await assert.rejects(assemble(network), /regtest/);
});

test('exact bytes of each inline asset match the policy and build is repeatable', async () => {
  const { html, manifest } = await assemble('regtest');
  assert.ok((await assemble('regtest')).html === html);
  assert.ok(manifest.sha256 === createHash('sha256').update(html).digest('hex'));
  assert.ok(!html.includes('PLACEHOLDER'));
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(manifest.policy === meta + "; frame-ancestors 'none'");
  for (const tag of ['style', 'script']) {
    const parts = html.split('<' + tag + '>');
    assert.equal(parts.length, 2);
    const code = parts[1].split('</' + tag + '>')[0];
    const hash = createHash('sha256').update(code).digest('base64');
    assert.ok(meta.includes(tag + "-src 'sha256-" + hash + "'"), tag + ' integrity');
  }
});

test('offline typography and logo match the dashboard assets', async () => {
  const { html, manifest } = await assemble('regtest');
  assert.ok(manifest.policy.includes('font-src data:;'));
  assert.ok(manifest.policy.includes("connect-src 'none'"));
  const fonts = Array.from(html.matchAll(/data:font\/woff2;base64,([a-z0-9+/=]+)/gi), (m) => m[1]);
  assert.equal(fonts.length, 4);
  for (const file of ['cinzel-variable', 'jetbrains-mono-variable', 'lato-400', 'lato-700']) {
    assert.ok(fonts.includes((await readFile('src/fonts/' + file + '.woff2')).toString('base64')));
  }
  assert.equal((html.match(/class="coin-logo__loop-/g) ?? []).length, 3);
  assert.ok(html.includes('class="coin-logo__ticks"'));
  assert.doesNotMatch(html, /font-variant:\s*small-caps|Georgia|>∞</);
});

test('server refuses an altered page before opening a port', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'btc-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, 'dist'));
  const { html, manifest } = await assemble('regtest');
  await writeFile(join(cwd, 'dist/index.html'), html + ' ');
  await writeFile(join(cwd, 'dist/manifest.json'), JSON.stringify(manifest));
  const outcome = spawnSync(process.execPath, [resolve('tools/serve.mjs'), '--ephemeral'], {
    cwd,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(outcome.status, 1);
  assert.ok(outcome.stderr.includes('Build check failed'));
});

test('only the loopback GET for the exact page is served', async (t) => {
  const server = await start();
  t.after(() => server.close());
  assert.equal(server.address().address, '127.0.0.1');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
  assert.ok(page.headers.get('content-security-policy') === manifest.policy);
  assert.equal(page.headers.get('cache-control'), 'no-store, no-transform');
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.ok(
    createHash('sha256')
      .update(await page.text())
      .digest('hex') === manifest.sha256,
  );
  assert.equal((await fetch(url + '?test')).status, 404);
  assert.equal((await fetch(url + 'manifest.json')).status, 404);
  assert.equal((await fetch(url, { method: 'POST' })).status, 404);
});

test('the offline source package includes every generator and its tests', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'cm-source-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const archive = spawnSync('python3', ['tools/archives.py', 'source', cwd], { encoding: 'utf8' });
  assert.equal(archive.status, 0, archive.stderr);
  const zip = join(cwd, 'Crypto-Direct-source-test.zip');
  const extract = spawnSync('python3', ['-m', 'zipfile', '-e', zip, cwd], { encoding: 'utf8' });
  assert.equal(extract.status, 0, extract.stderr);
  const root = join(cwd, 'coin-moebius-crypto-key-generator');
  for (const asset of ['bitcoin', 'monero', 'ethereum', 'zano']) {
    for (const suffix of ['.ts', '-backup.ts']) {
      const file = 'src/' + asset + suffix;
      assert.deepEqual(await readFile(join(root, file)), await readFile(file));
    }
  }
  assert.deepEqual(
    await readFile(join(root, 'test/ethereum.test.mjs')),
    await readFile('test/ethereum.test.mjs'),
  );
});
