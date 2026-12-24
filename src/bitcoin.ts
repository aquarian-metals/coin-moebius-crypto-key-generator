import { HARDENED_OFFSET, HDKey } from '@scure/bip32';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { p2wpkh } from '@scure/btc-signer/payment.js';
import { network, requireNetwork } from './network.ts';
import { NETWORK, TEST_NETWORK } from '@scure/btc-signer/utils.js';

const regtest = Object.freeze({ ...TEST_NETWORK, bech32: 'bcrt' });
export const versions = Object.freeze(
  network === 'mainnet'
    ? { private: 0x0488ade4, public: 0x0488b21e }
    : { private: 0x04358394, public: 0x043587cf },
);
export function addressAt(receive: string, index: number): string {
  requireNetwork();
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= HARDENED_OFFSET ||
    receive.length !== 111 ||
    !receive.startsWith(network === 'mainnet' ? 'xpub' : 'tpub')
  )
    throw new Error('Invalid branch or position');
  const node = HDKey.fromExtendedKey(receive, versions);
  if (
    node.depth !== 4 ||
    node.index !== 0 ||
    node.privateKey !== null ||
    node.publicExtendedKey !== receive
  )
    throw new Error('Expected a public receiving branch');
  const child = node.deriveChild(index);
  const bytes = child.publicKey;
  if (!bytes || child.index !== index) throw new Error('Invalid receiving key');
  return p2wpkh(bytes, network === 'mainnet' ? NETWORK : regtest).address;
}

export const bitcoin = Object.freeze({
  id: 'bitcoin',
  name: 'Bitcoin',
  profile: Object.freeze({
    version: 1,
    asset: 'BTC',
    network,
    format: 'p2wpkh',
  } as const),
  wallets: Object.freeze([
    'Trust Wallet',
    'Exodus',
    'Bitcoin.com Wallet',
    'Blockchain.com',
    'Coinbase Wallet',
    'SafePal',
    'Phantom',
    'MetaMask',
  ]),
  wordCount: 12,
  words: wordlist as readonly string[],
  restoreDate: false,
  spendingUnit: 'bitcoin',
  publicLabel: 'Bitcoin public receiving key',
  shortLabel: 'Bitcoin receiving key',
  viewLabel: '',
  firstLabel: 'First Bitcoin address',
  addressFormat: 'Native SegWit',
  restore:
    'Use a fresh account for real payments. Restore your backup in a Bitcoin wallet that supports native SegWit (BIP84). Choose account 0 with no extra passphrase.',
  check:
    'Restore your backup in your wallet first. Check its first Receive address against the one below. If they differ, stop. Only copy the public receiving key into the Dashboard.',
  kept: 'We don’t keep a copy of your recovery phrase (seed phrase), your private keys or any other private wallet details.',
  saved(store: string) {
    return `We save the public receiving key below for ${store}. It lets us see past and future payments to this account. It can’t be used to spend your bitcoin.`;
  },
  manual:
    'Select “Already have your public receiving key? Enter it manually.” Paste this key, choose Continue, then “I agree and save”.',
  agreement:
    'I allow Coin Moebius to save my Bitcoin public receiving key to create a new address for each order and monitor payments.',
  privacy:
    'This key shows past and future payments. It can’t spend your bitcoin. We never keep your recovery phrase or private keys.',
  validWords(words: string) {
    return /^([a-z]+ ){11}[a-z]+$/.test(words) && validateMnemonic(words, wordlist);
  },
  validReceiving(receive: string, first: string, view?: string) {
    if (view !== undefined) return false;
    if (receive.length !== 111 || first.length !== (network === 'mainnet' ? 42 : 44)) return false;
    try {
      return addressAt(receive, 0) === first;
    } catch {
      return false;
    }
  },
});
