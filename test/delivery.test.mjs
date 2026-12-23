import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { approvedRelease, digest } from '../tools/release.mjs';
import {
  checkResponse,
  configuration,
  localPort,
  portConflict,
  runLocalRuntime,
  start,
} from '../tools/serve.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'delivery-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('a rebuilt manifest cannot approve a changed page, version, policy or Worker', async (t) => {
  const cwd = await temporary(t);
  for (const path of [
    'dist/index.html',
    'dist/manifest.json',
    'src/delivery.mjs',
    'package.json',
    'release/regtest.json',
  ])
    await cp(path, join(cwd, path));
  function check() {
    return spawnSync(process.execPath, [resolve('tools/release.mjs')], {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
    });
  }
  assert.equal(check().status, 0);
  const { html, manifest, worker } = await approvedRelease();
  const write = (file, data) => writeFile(join(cwd, file), data);
  for (const changes of [
    { version: '0.0.1-regtest.0' },
    { policy: "default-src 'none'" },
    { network: 'mainnet' },
  ]) {
    await write('dist/manifest.json', JSON.stringify({ ...manifest, ...changes }));
    assert.equal(check().status, 1);
  }
  await write('dist/manifest.json', JSON.stringify(manifest));
  await write('src/delivery.mjs', Buffer.concat([worker, Buffer.from(' ')]));
  assert.equal(check().status, 1);
  await write('src/delivery.mjs', worker);
  const altered = html.toString().replace('Test mode', 'Test demo');
  assert.notEqual(digest(altered), manifest.sha256);
  await write('dist/index.html', altered);
  await write('dist/manifest.json', JSON.stringify({ ...manifest, sha256: digest(altered) }));
  assert.equal(check().status, 1);
  await write('dist/index.html', html);
  await write('dist/manifest.json', JSON.stringify(manifest));
  await write('release/regtest.json', '{}');
  assert.equal(check().status, 1);
});

test('the running Worker returns no page when a byte or the expected hash changes', async (t) => {
  const dir = await temporary(t);
  const { html, worker, manifest } = await approvedRelease();
  await writeFile(join(dir, 'delivery.mjs'), worker);
  const changed = Buffer.from(html);
  changed[10] ^= 1;
  for (const [page, pin] of [
    [changed, manifest.sha256],
    [html, '0'.repeat(64)],
    [html.subarray(0, 256), manifest.sha256],
  ]) {
    const port = await localPort();
    await writeFile(join(dir, 'index.html'), page);
    await writeFile(join(dir, 'local.capnp'), configuration(port, pin));
    const runtime = await runLocalRuntime(dir);
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/', { redirect: 'error' });
      assert.equal(r.status, 503);
      assert.equal((await r.bytes()).length, 0);
      assert.equal(r.headers.get('cache-control'), 'no-store, no-transform');
    } finally {
      await runtime.close();
    }
  }
});

test('Worker refuses other hosts, methods, partial requests, frames and worker registration', async (t) => {
  const server = await start();
  t.after(() => server.close());
  const status = await new Promise((resolve, reject) => {
    get(server.url, { headers: { Host: 'unrelated.invalid' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 404);
  for (const init of [
    { method: 'HEAD' },
    { method: 'OPTIONS' },
    { method: 'PUT' },
    { headers: { Range: 'bytes=0-99' } },
    { headers: { 'Service-Worker': 'script' } },
    { headers: { 'Sec-Fetch-Dest': 'iframe' } },
  ]) {
    const r = await fetch(server.url, init);
    assert.equal(r.status, 404);
    assert.equal((await r.bytes()).length, 0);
  }
  const r = await fetch(server.url);
  const { manifest, html } = await approvedRelease();
  assert.ok(html.equals(await r.bytes()));
  checkResponse(r, html, manifest);
  const raw = await new Promise((resolve, reject) => {
    get(server.url, (response) => {
      const chunks = [];
      response.on('data', (bytes) => chunks.push(bytes));
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    }).on('error', reject);
  });
  assert.ok(html.equals(raw));
  for (const header of [
    'content-security-policy',
    'cross-origin-opener-policy',
    'permissions-policy',
    'cache-control',
  ]) {
    const headers = new Headers(r.headers);
    headers.delete(header);
    assert.throws(
      () => checkResponse(new Response(null, { headers }), html, manifest),
      /response check/,
    );
  }
  for (const header of [
    'content-disposition',
    'content-encoding',
    'x-unexpected-header',
    'refresh',
    'location',
    'set-cookie',
    'link',
    'access-control-allow-origin',
  ]) {
    const headers = new Headers(r.headers);
    headers.set(header, 'invalid');
    assert.throws(
      () => checkResponse(new Response(null, { headers }), html, manifest),
      /response check/,
    );
  }
  assert.throws(
    () => checkResponse(new Response(null, { status: 302, headers: r.headers }), html, manifest),
    /response check/,
  );
  assert.throws(() => checkResponse(r, html.subarray(1), manifest), /response check/);
});

test('local runtime has one loopback socket, no bindings and no internet route', async () => {
  const { manifest } = await approvedRelease();
  const config = configuration(4180, manifest.sha256);
  assert.ok(config.includes('address = "127.0.0.1:4180"'));
  assert.ok(config.includes('allow = [], deny = ["0.0.0.0/0", "::/0"]'));
  assert.doesNotMatch(config, /bindings|external =|disk =/);
  assert.throws(() => configuration(0, manifest.sha256));
  assert.throws(() => configuration(4180, 'missing'));
  const source = await readFile('src/delivery.mjs', 'utf8');
  assert.doesNotMatch(source, /\b(?:console|caches|WebSocket|eval)\b/);
});

test('a port collision retries for an ephemeral test and refuses to use an occupied fixed port', async (t) => {
  const dir = await temporary(t);
  const occupied = createServer();
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening');
  t.after(() => {
    occupied.close();
  });
  const busy = occupied.address().port;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import {start} from './tools/serve.mjs'; await start(${busy});`],
    {
      env: { PATH: process.env.PATH, TMPDIR: dir, TEMP: dir, TMP: dir },
      encoding: 'utf8',
      timeout: 5000,
    },
  );
  assert.equal(child.status, 1);
  assert.match(child.stderr, /Worker port is already in use/);
  assert.deepEqual(await readdir(dir), []);
  const exhausted = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import {start} from './tools/serve.mjs'; await start(0,()=>${busy});`,
    ],
    {
      env: { PATH: process.env.PATH, TMPDIR: dir, TEMP: dir, TMP: dir },
      encoding: 'utf8',
      timeout: 5000,
    },
  );
  assert.equal(exhausted.status, 1);
  assert.match(exhausted.stderr, /Worker port is already in use/);
  assert.deepEqual(await readdir(dir), []);
  let tries = 0;
  const server = await start(0, () => (++tries === 1 ? busy : localPort()));
  t.after(() => server.close());
  assert.equal(tries, 2);
  assert.notEqual(server.address().port, busy);
  assert.equal((await fetch(server.url)).status, 200);
  tries = 0;
  await assert.rejects(
    start(0, () => {
      tries++;
      return busy;
    }),
    /already in use/,
  );
  assert.equal(tries, 3);
});

test('runtime startup detects split and platform-specific bind diagnostics only', async () => {
  for (const parts of [
    ['Address al', 'ready in use'],
    ['EADDRIN', 'USE'],
    ['Bind failed (os error 98)'],
    ['address in use'],
  ])
    assert.equal(await portConflict(parts.map((x) => Buffer.from(x))), true);
  assert.equal(await portConflict(['Bad configuration']), false);
  assert.equal(await portConflict(['A'.repeat(8192), 'EADDRINUSE']), false);
});
