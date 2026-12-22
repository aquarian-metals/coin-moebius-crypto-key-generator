import { addressAt } from './account.ts';
import { requireRegtest } from './regtest.ts';

export type Receiving = Readonly<{ receive: string; first: string }>;

export function isReceiving(data: unknown): data is Receiving {
  if (!data || typeof data !== 'object' || !('receive' in data) || !('first' in data)) return false;
  const { receive, first } = data;
  if (
    typeof receive !== 'string' ||
    receive.length !== 111 ||
    typeof first !== 'string' ||
    first.length !== 44
  )
    return false;
  try {
    return addressAt(receive, 0) === first;
  } catch {
    return false;
  }
}

export function publicDetails(data: Receiving) {
  requireRegtest();
  const { receive, first } = data;
  if (!isReceiving({ receive, first })) throw new Error('Disclosure denied');
  return Object.freeze({ version: 1, asset: 'BTC', network: 'regtest', format: 'p2wpkh', receive });
}

export function disclosure(data: Receiving, approved: boolean) {
  if (approved !== true) throw new Error('Disclosure denied');
  return publicDetails(data);
}
