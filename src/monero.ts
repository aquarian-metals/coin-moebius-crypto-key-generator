import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToNumberLE, hexToBytes, numberToBytesLE } from '@noble/curves/utils.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { base58xmr } from '@scure/base';
import { words as wordlist } from './monero-words.ts';
import { network, requireNetwork } from './network.ts';

const Point = ed25519.Point;
const order = Point.Fn.ORDER;
const listSize = BigInt(wordlist.length);
const prefixLength = 3;
const phraseLength = 25;
const keyLength = 32;
const addressLength = 69;
const positions = new Map(wordlist.map((word, index) => [word, BigInt(index)]));
const prefixes = Object.freeze(
  network === 'mainnet' ? { primary: 18, subaddress: 42 } : { primary: 24, subaddress: 36 },
);
const subaddressLabel = Uint8Array.from([...'SubAddr'].map((c) => c.charCodeAt(0)).concat(0));
const checksumTable = Uint32Array.from({ length: 256 }, (_, start) => {
  let value = start;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value >>> 0;
});

function checksumWord(first: readonly string[]): string {
  let value = 0xffffffff;
  for (const word of first)
    for (const letter of word.slice(0, prefixLength))
      value = checksumTable[(value ^ letter.charCodeAt(0)) & 0xff]! ^ (value >>> 8);
  return first[((value ^ 0xffffffff) >>> 0) % first.length]!;
}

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

function encodeAddress(prefix: number, first: Uint8Array, second: Uint8Array): string {
  const body = concat(Uint8Array.of(prefix), first, second);
  return base58xmr.encode(concat(body, keccak_256(body).subarray(0, 4)));
}

function decodeAddress(address: string, prefix: number) {
  const bytes = base58xmr.decode(address);
  if (bytes.length !== addressLength || bytes[0] !== prefix) throw new Error('Invalid address');
  const body = bytes.subarray(0, addressLength - 4);
  const sum = keccak_256(body);
  if (bytes.subarray(addressLength - 4).some((byte, index) => byte !== sum[index]))
    throw new Error('Invalid address');
  const spend = body.slice(1, 1 + keyLength);
  const view = body.slice(1 + keyLength);
  if (base58xmr.encode(bytes) !== address) throw new Error('Invalid address');
  return { spend, view };
}

export function drawSpendKey(): Uint8Array {
  requireNetwork();
  const bytes = new Uint8Array(keyLength);
  for (;;) {
    globalThis.crypto.getRandomValues(bytes);
    bytes[keyLength - 1]! &= 0x1f;
    const value = bytesToNumberLE(bytes);
    if (value !== 0n && value < order) return bytes;
  }
}

export function wordsFor(spendKey: Uint8Array): string {
  requireNetwork();
  scalar(spendKey);
  const out: string[] = [];
  for (let at = 0; at < keyLength; at += 4) {
    const value = bytesToNumberLE(spendKey.subarray(at, at + 4));
    const one = value % listSize;
    const two = (value / listSize + one) % listSize;
    const three = (value / listSize / listSize + two) % listSize;
    out.push(wordlist[Number(one)]!, wordlist[Number(two)]!, wordlist[Number(three)]!);
  }
  out.push(checksumWord(out));
  return out.join(' ');
}

export function spendKeyFor(phrase: string): Uint8Array {
  requireNetwork();
  const given = phrase.split(' ');
  if (given.length !== phraseLength) throw new Error('Invalid recovery phrase');
  const first = given.slice(0, phraseLength - 1);
  const indexes = first.map((word) => positions.get(word));
  if (indexes.includes(undefined) || checksumWord(first) !== given[phraseLength - 1])
    throw new Error('Invalid recovery phrase');
  const key = new Uint8Array(keyLength);
  for (let group = 0; group < keyLength / 4; group++) {
    const one = indexes[group * 3]!;
    const two = indexes[group * 3 + 1]!;
    const three = indexes[group * 3 + 2]!;
    const value =
      one +
      listSize * ((listSize - one + two) % listSize) +
      listSize * listSize * ((listSize - two + three) % listSize);
    if (value > 0xffffffffn) {
      key.fill(0);
      throw new Error('Invalid recovery phrase');
    }
    key.set(numberToBytesLE(value, 4), group * 4);
  }
  try {
    scalar(key);
    if (wordsFor(key) !== phrase) throw new Error('Invalid recovery phrase');
  } catch {
    key.fill(0);
    throw new Error('Invalid recovery phrase');
  }
  return key;
}

export function viewKeyFor(spendKey: Uint8Array): Uint8Array {
  requireNetwork();
  scalar(spendKey);
  return reduced(keccak_256(spendKey));
}

export function primaryAddress(spendKey: Uint8Array, viewKey: Uint8Array): string {
  requireNetwork();
  return encodeAddress(
    prefixes.primary,
    Point.BASE.multiply(scalar(spendKey)).toBytes(),
    Point.BASE.multiply(scalar(viewKey)).toBytes(),
  );
}

export function matchesViewKey(address: string, viewKey: Uint8Array): boolean {
  requireNetwork();
  try {
    const { view } = decodeAddress(address, prefixes.primary);
    const expected = Point.BASE.multiply(scalar(viewKey)).toBytes();
    return view.every((byte, index) => byte === expected[index]);
  } catch {
    return false;
  }
}

export function addressAt(address: string, viewKey: Uint8Array, index: number): string {
  requireNetwork();
  if (!Number.isInteger(index) || index < 1 || index > 0xffffffff)
    throw new Error('Invalid position');
  if (!matchesViewKey(address, viewKey)) throw new Error('Invalid viewing details');
  const { spend } = decodeAddress(address, prefixes.primary);
  const base = Point.fromBytes(spend);
  if (!base.isTorsionFree() || base.is0()) throw new Error('Invalid address');
  const secret = scalar(viewKey);
  const offset = scalar(
    reduced(
      keccak_256(
        concat(subaddressLabel, viewKey, numberToBytesLE(0, 4), numberToBytesLE(index, 4)),
      ),
    ),
  );
  const spendPoint = base.add(Point.BASE.multiply(offset));
  return encodeAddress(
    prefixes.subaddress,
    spendPoint.toBytes(),
    spendPoint.multiply(secret).toBytes(),
  );
}

export function validWords(phrase: string): boolean {
  try {
    spendKeyFor(phrase).fill(0);
    return true;
  } catch {
    return false;
  }
}

export const monero = Object.freeze({
  id: 'monero',
  name: 'Monero',
  profile: Object.freeze({
    version: 1,
    asset: 'XMR',
    network: network === 'mainnet' ? 'mainnet' : 'stagenet',
    format: 'subaddress',
  } as const),
  wallets: Object.freeze(['Cake Wallet', 'Monero GUI Wallet', 'Feather Wallet']),
  wordCount: phraseLength,
  words: wordlist,
  restoreDate: true,
  spendingUnit: 'monero',
  publicLabel: 'Monero main address',
  shortLabel: 'Monero main address',
  viewLabel: 'Monero private view key',
  firstLabel: '',
  addressFormat: 'Subaddress for each order',
  restore:
    'Use a fresh wallet for real payments. Restore your backup in a Monero wallet that accepts a 25-word legacy seed, with no extra passphrase. Enter the restore date shown with your words.',
  check:
    'Restore your backup in your wallet first. Check its main address against the one below. If they differ, stop. Only copy the main address and the private view key into the Dashboard.',
  kept: 'We don’t keep a copy of your recovery phrase (seed phrase) or your private spend key.',
  saved() {
    return 'We save your Monero main address and private view key. Anyone with both can see the amount of every past and future payment to this wallet, including payments outside your store. These details can’t be used to spend your Monero.';
  },
  manual:
    'Select “Already have your main address and private view key? Enter them manually.” Paste both, choose Continue, then “I agree and save”.',
  agreement:
    'I allow Coin Moebius to save my Monero main address and private view key to create a new address for each order and monitor payments.',
  privacy:
    'The private view key shows past and future payments. It can’t spend your monero. We never keep your recovery phrase or private spend key.',
  validWords,
  validReceiving(receive: string, first: string, view?: string) {
    if (view === undefined || !/^[0-9a-f]{64}$/.test(view)) return false;
    const key = hexToBytes(view);
    try {
      return addressAt(receive, key, 1) === first;
    } catch {
      return false;
    } finally {
      key.fill(0);
    }
  },
});
