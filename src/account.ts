import { requireRegtest } from './regtest.ts';
import { HARDENED_OFFSET, HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { p2wpkh } from '@scure/btc-signer/payment.js';
import { TEST_NETWORK } from '@scure/btc-signer/utils.js';

const regtest = Object.freeze({ ...TEST_NETWORK, bech32: 'bcrt' });
const versions = { private: 0x04358394, public: 0x043587cf };
const path = [HARDENED_OFFSET + 84, HARDENED_OFFSET + 1, HARDENED_OFFSET, 0];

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

export function addressAt(receive: string, index: number): string {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= HARDENED_OFFSET ||
    !receive.startsWith('tpub')
  )
    throw new Error('Invalid branch or position');
  const node = HDKey.fromExtendedKey(receive, versions);
  if (node.depth !== 4 || node.index !== 0 || node.privateKey !== null)
    throw new Error('Expected a public receiving branch');
  const child = node.deriveChild(index);
  const bytes = child.publicKey;
  if (!bytes || child.index !== index) throw new Error('Invalid receiving key');
  return p2wpkh(bytes, regtest).address;
}

export function createBackup() {
  requireRegtest();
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
  requireRegtest();
  if (!validateMnemonic(backup.words, wordlist)) return false;
  const seed = mnemonicToSeedSync(backup.words, '');
  try {
    const receive = receiveOnly(seed);
    return receive === backup.receive && addressAt(receive, 0) === backup.first;
  } finally {
    seed.fill(0);
  }
}
