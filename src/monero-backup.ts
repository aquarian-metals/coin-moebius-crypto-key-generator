import { bytesToHex, hexToBytes } from '@noble/curves/utils.js';
import {
  addressAt,
  drawSpendKey,
  matchesViewKey,
  primaryAddress,
  spendKeyFor,
  viewKeyFor,
  wordsFor,
} from './monero.ts';
import { requireNetwork } from './network.ts';

type MoneroBackup = Readonly<{ words: string; receive: string; first: string; view: string }>;

function detailsFor(spendKey: Uint8Array) {
  const key = viewKeyFor(spendKey);
  try {
    const receive = primaryAddress(spendKey, key);
    return { receive, first: addressAt(receive, key, 1), view: bytesToHex(key) };
  } finally {
    key.fill(0);
  }
}

export function createMoneroBackup(): MoneroBackup {
  requireNetwork();
  const spendKey = drawSpendKey();
  try {
    return Object.freeze({ words: wordsFor(spendKey), ...detailsFor(spendKey) });
  } finally {
    spendKey.fill(0);
  }
}

export function verifyMoneroBackup(backup: {
  words: string;
  receive: string;
  first: string;
  view?: string;
}): boolean {
  requireNetwork();
  let spendKey: Uint8Array | undefined;
  let key: Uint8Array | undefined;
  try {
    if (backup.view === undefined || !/^[0-9a-f]{64}$/.test(backup.view)) return false;
    spendKey = spendKeyFor(backup.words);
    const expected = detailsFor(spendKey);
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
    spendKey?.fill(0);
    key?.fill(0);
  }
}
