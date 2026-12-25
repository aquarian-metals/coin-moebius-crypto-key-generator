import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { network } from './network.ts';

function checksummed(digits: string): string {
  const hash = bytesToHex(keccak_256(new TextEncoder().encode(digits)));
  return (
    '0x' +
    Array.from(digits, (digit, at) =>
      parseInt(hash[at]!, 16) >= 8 ? digit.toUpperCase() : digit,
    ).join('')
  );
}

export function addressOf(publicKey: Uint8Array): string {
  const point = secp256k1.Point.fromBytes(publicKey).toBytes(false);
  return checksummed(bytesToHex(keccak_256(point.subarray(1)).subarray(12)));
}

export function validAddress(value: string): boolean {
  return (
    /^0x[0-9a-fA-F]{40}$/.test(value) &&
    !/^0x0{40}$/.test(value) &&
    checksummed(value.slice(2).toLowerCase()) === value
  );
}

export const ethereum = Object.freeze({
  id: 'ethereum',
  name: 'Ethereum',
  profile: Object.freeze({
    version: 1,
    asset: 'ETH',
    network: network === 'mainnet' ? 'mainnet' : 'sepolia',
    format: 'account',
  } as const),
  wallets: Object.freeze(['MetaMask', 'Trust Wallet', 'Exodus', 'Phantom']),
  wordCount: 12,
  words: wordlist as readonly string[],
  restoreDate: false,
  spendingUnit: 'coins',
  publicLabel: 'Ethereum receiving address',
  shortLabel: 'Ethereum receiving address',
  viewLabel: '',
  firstLabel: '',
  addressFormat: 'Ethereum address',
  restore:
    'Use a fresh account for real payments. Restore your backup in an Ethereum wallet. Choose the first account with no extra passphrase.',
  check:
    'Restore your backup in your wallet first. Check its Ethereum address against the one below. If they differ, stop. Only copy the receiving address into the Dashboard.',
  kept: 'We don’t keep a copy of your recovery phrase (seed phrase), your private keys or any other private wallet details.',
  saved(store: string) {
    return `We save the receiving address below for ${store}. It lets us see past and future payments to this account. It can’t be used to spend your coins.`;
  },
  manual:
    'Select “Already have your Ethereum receiving address? Enter it manually.” Paste this address, choose Continue, then “I agree and save”.',
  agreement: 'I allow Coin Moebius to save my Ethereum receiving address to monitor payments.',
  privacy:
    'This address shows past and future payments. It can’t spend your coins. We never keep your recovery phrase or private keys.',
  validWords(words: string) {
    return /^([a-z]+ ){11}[a-z]+$/.test(words) && validateMnemonic(words, wordlist);
  },
  validReceiving(receive: string, first: string, view?: string) {
    return view === undefined && receive === first && validAddress(receive);
  },
});
