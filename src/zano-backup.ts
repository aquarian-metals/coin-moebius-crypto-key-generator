import { bytesToHex, hexToBytes } from '@noble/curves/utils.js';
import {
  drawSeed,
  matchesViewKey,
  primaryAddress,
  seedFor,
  spendKeyFor,
  viewKeyFor,
  weekOf,
  wordsFor,
} from './zano.ts';
import { requireNetwork } from './network.ts';

type ZanoBackup = Readonly<{ words: string; receive: string; first: string; view: string }>;

function detailsFor(seed: Uint8Array) {
  const spendKey = spendKeyFor(seed);
  const key = viewKeyFor(spendKey);
  try {
    const receive = primaryAddress(spendKey, key);
    return { receive, first: receive, view: bytesToHex(key) };
  } finally {
    spendKey.fill(0);
    key.fill(0);
  }
}

export function createZanoBackup(): ZanoBackup {
  requireNetwork();
  const seed = drawSeed();
  try {
    return Object.freeze({ words: wordsFor(seed, weekOf(Date.now())), ...detailsFor(seed) });
  } finally {
    seed.fill(0);
  }
}

export function verifyZanoBackup(backup: {
  words: string;
  receive: string;
  first: string;
  view?: string;
}): boolean {
  requireNetwork();
  let seed: Uint8Array | undefined;
  let key: Uint8Array | undefined;
  try {
    if (backup.view === undefined || !/^[0-9a-f]{64}$/.test(backup.view)) return false;
    seed = seedFor(backup.words);
    const expected = detailsFor(seed);
    key = hexToBytes(backup.view);
    return (
      expected.receive === backup.receive &&
      expected.view === backup.view &&
      expected.first === backup.first &&
      matchesViewKey(backup.receive, key)
    );
  } catch {
    return false;
  } finally {
    seed?.fill(0);
    key?.fill(0);
  }
}
