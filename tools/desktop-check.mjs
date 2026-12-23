import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { approvedRelease, digest } from './release.mjs';

export function embeddedCopies(binary, page) {
  let count = 0;
  let start = 0;
  for (;;) {
    const found = binary.indexOf(page, start);
    if (found === -1) break;
    count++;
    start = found + page.length;
  }
  if (!count) throw new Error('Reviewed Bitcoin page missing from desktop executable');
  return count;
}

if (import.meta.main) {
  if (process.argv.length < 3) throw new Error('Pass the path to each desktop executable');
  const network =
    process.argv[2] === '--mainnet' ? process.argv.splice(2, 1)[0].slice(2) : 'regtest';
  if (process.argv.length < 3) throw new Error('Pass an executable');
  const { html, manifest } = await approvedRelease(undefined, network);
  for (const path of process.argv.slice(2)) {
    const file = await readFile(path);
    const copies = embeddedCopies(file, html);
    console.log(
      JSON.stringify({ file: basename(path), sha256: digest(file), page: manifest.sha256, copies }),
    );
  }
}
