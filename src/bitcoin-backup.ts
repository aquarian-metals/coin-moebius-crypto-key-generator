import { requireNetwork, network } from './network.ts';
import { HARDENED_OFFSET, HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { addressAt, versions } from './bitcoin.ts';
const path = [
  HARDENED_OFFSET + 84,
  HARDENED_OFFSET + (network === 'mainnet' ? 0 : 1),
  HARDENED_OFFSET,
  0,
];

function receiveOnly(seed: Uint8Array): string {
  let key = HDKey.fromMasterSeed(seed, versions);
  try {
    for (const index of path) {
      const parent = key;
      key = parent.deriveChild(index);
      parent.wipePrivateData();
      if (key.index !== index) throw new Error('Unexpected child');
    }
    return key.publicExtendedKey;
  } finally {
    key.wipePrivateData();
  }
}

export function createBackup() {
  requireNetwork();
  const entropy = new Uint8Array(16);
  let seed: Uint8Array | undefined;
  try {
    globalThis.crypto.getRandomValues(entropy);
    const words = entropyToMnemonic(entropy, wordlist);
    seed = mnemonicToSeedSync(words, '');
    const receive = receiveOnly(seed);
    return { words, receive, first: addressAt(receive, 0) };
  } finally {
    entropy.fill(0);
    seed?.fill(0);
  }
}

export function verifyBackup(backup: ReturnType<typeof createBackup>) {
  requireNetwork();
  if (!validateMnemonic(backup.words, wordlist)) return false;
  const seed = mnemonicToSeedSync(backup.words, '');
  try {
    const receive = receiveOnly(seed);
    return receive === backup.receive && addressAt(receive, 0) === backup.first;
  } finally {
    seed.fill(0);
  }
}
