import { bitcoin } from './bitcoin.ts';
import { ethereum } from './ethereum.ts';
import { monero } from './monero.ts';
import { requireNetwork } from './network.ts';
import { zano } from './zano.ts';

export const generators = Object.freeze([bitcoin, monero, ethereum, zano] as const);
export type Generator = (typeof generators)[number];
export type Receiving = Readonly<{
  profile: Generator['profile'];
  receive: string;
  first: string;
  view?: string;
}>;

function exactFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Reflect.ownKeys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

export function generatorFor(profile: unknown): Generator {
  requireNetwork();
  if (exactFields(profile, ['version', 'asset', 'network', 'format'])) {
    const match = generators.find(
      ({ profile: p }) =>
        p.version === profile.version &&
        p.asset === profile.asset &&
        p.network === profile.network &&
        p.format === profile.format,
    );
    if (match) return match;
  }
  throw new Error('Unsupported account format');
}

export function isReceiving(data: unknown): data is Receiving {
  if (
    !data ||
    typeof data !== 'object' ||
    !('profile' in data) ||
    !('receive' in data) ||
    !('first' in data)
  )
    return false;
  const { profile, receive, first } = data;
  const view = 'view' in data ? data.view : undefined;
  if (
    typeof receive !== 'string' ||
    typeof first !== 'string' ||
    (view !== undefined && typeof view !== 'string')
  )
    return false;
  try {
    return generatorFor(profile).validReceiving(receive, first, view);
  } catch {
    return false;
  }
}

export function acceptBackup(selected: Generator, data: unknown): Receiving {
  const fields = ['profile', 'words', 'receive', 'first'];
  if (selected.viewLabel) fields.push('view');
  if (
    !exactFields(data, fields) ||
    generatorFor(data.profile) !== selected ||
    typeof data.words !== 'string' ||
    !selected.validWords(data.words) ||
    !isReceiving(data)
  )
    throw new Error('Invalid account');
  const { receive, first, view } = data;
  return Object.freeze({
    profile: selected.profile,
    receive,
    first,
    ...(view === undefined ? {} : { view }),
  });
}
