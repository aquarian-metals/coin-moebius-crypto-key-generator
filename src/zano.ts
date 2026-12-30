import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToNumberLE, hexToBytes, numberToBytesLE } from '@noble/curves/utils.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { base58xmr } from '@scure/base';
import { words as wordlist } from './zano-words.ts';
import { network, requireNetwork } from './network.ts';

const Point = ed25519.Point;
const order = Point.Fn.ORDER;
const listSize = BigInt(wordlist.length);
const phraseLength = 26;
const seedWords = 24;
const keyLength = 32;
const addressTag = Uint8Array.of(0xc5, 0x01);
const addressLength = addressTag.length + keyLength * 2 + 4;
const firstWeek = 1543622400;
const week = 604800;
const weekLimit = 800;
const checksumLimit = BigInt(wordlist.length >> 1);
const positions = new Map(wordlist.map((word, index) => [word, BigInt(index)]));

function scalar(bytes: Uint8Array): bigint {
  if (bytes.length !== keyLength) throw new Error('Invalid key length');
  const value = bytesToNumberLE(bytes);
  if (value === 0n || value >= order) throw new Error('Invalid key');
  return value;
}

function reduced(bytes: Uint8Array): Uint8Array {
  const value = bytesToNumberLE(bytes) % order;
  if (value === 0n) throw new Error('Invalid key');
  return numberToBytesLE(value, keyLength);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function decodeAddress(address: string) {
  const bytes = base58xmr.decode(address);
  if (
    bytes.length !== addressLength ||
    addressTag.some((byte, index) => bytes[index] !== byte) ||
    base58xmr.encode(bytes) !== address
  )
    throw new Error('Invalid address');
  const body = bytes.subarray(0, addressLength - 4);
  const sum = keccak_256(body);
  if (bytes.subarray(addressLength - 4).some((byte, index) => byte !== sum[index]))
    throw new Error('Invalid address');
  const spend = body.slice(addressTag.length, addressTag.length + keyLength);
  const view = body.slice(addressTag.length + keyLength);
  const spendPoint = Point.fromBytes(spend);
  if (spendPoint.is0() || !spendPoint.isTorsionFree()) throw new Error('Invalid address');
  return { spend, view };
}

export function drawSeed(): Uint8Array {
  requireNetwork();
  const bytes = new Uint8Array(keyLength);
  for (;;) {
    globalThis.crypto.getRandomValues(bytes);
    try {
      spendKeyFor(bytes).fill(0);
      return bytes;
    } catch {
      continue;
    }
  }
}

export function weekOf(time: number): number {
  const weeks = Math.floor((Math.floor(time / 1000) - firstWeek) / week);
  if (!Number.isInteger(weeks) || weeks < 0 || weeks >= weekLimit)
    throw new Error('Invalid creation date');
  return weeks;
}

function checksumWord(seed: Uint8Array, weeks: number): string {
  const first = keccak_256(seed);
  first.set(numberToBytesLE(BigInt(firstWeek + weeks * week), 8));
  const value = bytesToNumberLE(keccak_256(first).subarray(0, 8)) % (checksumLimit + 1n);
  first.fill(0);
  return wordlist[Number((value === checksumLimit ? 0n : value) << 1n)]!;
}

export function wordsFor(seed: Uint8Array, weeks: number): string {
  requireNetwork();
  if (seed.length !== keyLength) throw new Error('Invalid key length');
  if (!Number.isInteger(weeks) || weeks < 0 || weeks >= weekLimit)
    throw new Error('Invalid creation date');
  const out: string[] = [];
  for (let at = 0; at < keyLength; at += 4) {
    const value = bytesToNumberLE(seed.subarray(at, at + 4));
    const one = value % listSize;
    const two = (value / listSize + one) % listSize;
    const three = (value / listSize / listSize + two) % listSize;
    out.push(wordlist[Number(one)]!, wordlist[Number(two)]!, wordlist[Number(three)]!);
  }
  out.push(wordlist[weeks]!, checksumWord(seed, weeks));
  return out.join(' ');
}

export function seedFor(phrase: string): Uint8Array {
  requireNetwork();
  const given = phrase.split(' ');
  if (given.length !== phraseLength) throw new Error('Invalid recovery phrase');
  const indexes = given.map((word) => positions.get(word));
  if (indexes.includes(undefined)) throw new Error('Invalid recovery phrase');
  const seed = new Uint8Array(keyLength);
  for (let group = 0; group < seedWords / 3; group++) {
    const one = indexes[group * 3]!;
    const two = indexes[group * 3 + 1]!;
    const three = indexes[group * 3 + 2]!;
    const value =
      one +
      listSize * ((listSize - one + two) % listSize) +
      listSize * listSize * ((listSize - two + three) % listSize);
    if (value > 0xffffffffn) {
      seed.fill(0);
      throw new Error('Invalid recovery phrase');
    }
    seed.set(numberToBytesLE(value, 4), group * 4);
  }
  try {
    if (wordsFor(seed, Number(indexes[seedWords]!)) !== phrase)
      throw new Error('Invalid recovery phrase');
    spendKeyFor(seed).fill(0);
  } catch {
    seed.fill(0);
    throw new Error('Invalid recovery phrase');
  }
  return seed;
}

export function spendKeyFor(seed: Uint8Array): Uint8Array {
  requireNetwork();
  if (seed.length !== keyLength) throw new Error('Invalid key length');
  const wide = concat(seed, keccak_256(seed));
  try {
    return reduced(wide);
  } finally {
    wide.fill(0);
  }
}

export function viewKeyFor(spendKey: Uint8Array): Uint8Array {
  requireNetwork();
  scalar(spendKey);
  return reduced(keccak_256(spendKey));
}

export function primaryAddress(spendKey: Uint8Array, viewKey: Uint8Array): string {
  requireNetwork();
  const body = concat(
    addressTag,
    Point.BASE.multiply(scalar(spendKey)).toBytes(),
    Point.BASE.multiply(scalar(viewKey)).toBytes(),
  );
  return base58xmr.encode(concat(body, keccak_256(body).subarray(0, 4)));
}

export function matchesViewKey(address: string, viewKey: Uint8Array): boolean {
  requireNetwork();
  try {
    const { view } = decodeAddress(address);
    const expected = Point.BASE.multiply(scalar(viewKey)).toBytes();
    return view.every((byte, index) => byte === expected[index]);
  } catch {
    return false;
  }
}

export function validWords(phrase: string): boolean {
  try {
    seedFor(phrase).fill(0);
    return true;
  } catch {
    return false;
  }
}

export const zano = Object.freeze({
  id: 'zano',
  name: 'Zano',
  profile: Object.freeze({
    version: 1,
    asset: 'ZANO',
    network: network === 'mainnet' ? 'mainnet' : 'testnet',
    format: 'integrated',
  } as const),
  wallets: Object.freeze(['Zano Wallet', 'Edge Wallet', 'Freedom Wallet']),
  wordCount: phraseLength,
  words: wordlist,
  restoreDate: false,
  spendingUnit: 'coins',
  publicLabel: 'Zano address',
  shortLabel: 'Zano address',
  viewLabel: 'Zano private view key',
  firstLabel: '',
  addressFormat: 'Payment ID for each order',
  restore:
    'Use a fresh wallet for real payments. Restore your backup in a Zano wallet that accepts a 26-word seed phrase, with no extra passphrase.',
  check:
    'Restore your backup in your wallet first. Check its address against the one below. If they differ, stop. Only copy the address and the private view key into the Dashboard.',
  kept: 'We don’t keep a copy of your recovery phrase (seed phrase) or your private spend key.',
  saved() {
    return 'We save your Zano address and private view key. Anyone with both can see the amount of every past and future payment to this wallet, including payments outside your store. These details can’t be used to spend your coins.';
  },
  manual:
    'Select “Already have your Zano address and private view key? Enter them manually.” Paste both, choose Continue, then “I agree and save”.',
  agreement:
    'I allow Coin Moebius to save my Zano address and private view key to create a payment address for each order and monitor payments.',
  privacy:
    'The private view key shows past and future payments. It can’t spend your coins. We never keep your recovery phrase or private spend key.',
  validWords,
  validReceiving(receive: string, first: string, view?: string) {
    if (view === undefined || !/^[0-9a-f]{64}$/.test(view) || receive !== first) return false;
    const key = hexToBytes(view);
    try {
      return matchesViewKey(receive, key);
    } finally {
      key.fill(0);
    }
  },
});
