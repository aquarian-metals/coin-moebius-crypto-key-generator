import { HARDENED_OFFSET, HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { addressOf } from './ethereum.ts';
import { requireNetwork } from './network.ts';

const path = [HARDENED_OFFSET + 44, HARDENED_OFFSET + 60, HARDENED_OFFSET, 0, 0];

export function addressFor(seed: Uint8Array): string {
  let key = HDKey.fromMasterSeed(seed);
  try {
    for (const index of path) {
      const parent = key;
      key = parent.deriveChild(index);
      parent.wipePrivateData();
      if (key.index !== index) throw new Error('Unexpected child');
    }
    if (!key.publicKey) throw new Error('Invalid receiving key');
    return addressOf(key.publicKey);
  } finally {
    key.wipePrivateData();
  }
}

export function createEthereumBackup() {
  requireNetwork();
  const entropy = new Uint8Array(16);
  let seed: Uint8Array | undefined;
  try {
    globalThis.crypto.getRandomValues(entropy);
    const words = entropyToMnemonic(entropy, wordlist);
    seed = mnemonicToSeedSync(words, '');
    const receive = addressFor(seed);
    return { words, receive, first: receive };
  } finally {
    entropy.fill(0);
    seed?.fill(0);
  }
}

export function verifyEthereumBackup(backup: ReturnType<typeof createEthereumBackup>) {
  requireNetwork();
  if (!validateMnemonic(backup.words, wordlist)) return false;
  const seed = mnemonicToSeedSync(backup.words, '');
  try {
    const receive = addressFor(seed);
    return receive === backup.receive && receive === backup.first;
  } finally {
    seed.fill(0);
  }
}
