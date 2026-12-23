import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import decodeQR from 'qr/decode.js';
import { paintCode } from '../src/backup.ts';
import {
  assertLibraries,
  verifiedLibraries,
  checkBundle,
  libraryNotices,
} from '../tools/libraries.mjs';
import { embeddedCopies } from '../tools/desktop-check.mjs';
import { approvedRelease } from '../tools/release.mjs';
const json = (file) => readFile(file, 'utf8').then(JSON.parse);

test('the browser and each desktop binary must contain the reviewed Bitcoin bytes', async () => {
  const { html } = await approvedRelease();
  assert.equal(embeddedCopies(Buffer.concat([Buffer.from('test-data'), html]), html), 1);
  const changed = Buffer.from(html);
  changed[12] ^= 1;
  assert.throws(() => embeddedCopies(changed, html), /missing/);
});
test('desktop requests no extra Tauri capabilities, remote UI or plugins', async () => {
  const { app, build, plugins } = await json('src-tauri/tauri.conf.json');
  assert.deepEqual(app.security.capabilities, []);
  assert.deepEqual(app.windows, []);
  assert.equal(app.withGlobalTauri, false);
  assert.equal(build.devUrl, undefined);
  assert.equal(plugins, undefined);
  const manifest = await readFile('src-tauri/Cargo.toml', 'utf8');
  assert.doesNotMatch(manifest, /tauri-plugin|devtools|protocol-asset/);
});
test('only reviewed Bitcoin libraries and credited versions enter the generator', async () => {
  const p = await verifiedLibraries();
  const pkg = await json('package.json');
  const lock = await json('package-lock.json');
  const notices = await readFile('THIRD-PARTY-NOTICES.md', 'utf8');
  assert.equal(await libraryNotices(p, lock), notices);
  for (const row of p.packages) {
    assert.equal(notices.split('## ' + row.name + ' ' + row.version).length, 2);
    assert.ok(notices.includes('[' + row.author + '](' + row.source + ') · ' + row.role));
  }
  const revised = structuredClone(p);
  revised.packages[0].role = 'Updated library role';
  assert.match(await libraryNotices(revised, lock), /Updated library role/);
  for (const change of [
    { license: 'unknown' },
    { author: '' },
    { version: '0.0.1' },
    { integrity: 'changed' },
    { source: 'file:///tmp' },
  ]) {
    const copy = structuredClone(p);
    Object.assign(copy.packages[0], change);
    assert.throws(() => assertLibraries(copy, pkg, lock, notices));
  }
  assert.throws(() => assertLibraries(p, pkg, lock, ''));
  assert.throws(() => checkBundle(['node_modules/unreviewed/index.js'], p, false));
  assert.throws(() => checkBundle(['src/bitcoin-backup.ts'], p, true));
  const other = structuredClone(lock);
  other.packages['node_modules/@noble/curves'].integrity = 'unexpected';
  assert.throws(() => assertLibraries(p, pkg, other, notices));
});
test('a QR painted locally reads back exactly, with no clipboard or network', () => {
  const sample =
    'this is a harmless sample for the local QR check with enough text to fill a phrase';
  let image;
  const surface = {
    getContext() {
      const { width, height } = this;
      const data = new Uint8Array(width * height * 4);
      image = { data, width, height };
      return {
        fillStyle: '#fff',
        fillRect(x, y, w, h) {
          const channel = this.fillStyle === '#fff' ? 255 : 0;
          for (let j = y; j < y + h; j++)
            for (let i = x; i < x + w; i++)
              data.set([channel, channel, channel, 255], (j * width + i) * 4);
        },
      };
    },
  };
  paintCode(surface, sample);
  assert.equal(decodeQR(image), sample);
});
