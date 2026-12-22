import { bitcoin } from './bitcoin.ts';
import { requireRegtest } from './regtest.ts';

export const generators = Object.freeze([bitcoin] as const);
export type Generator = (typeof generators)[number];
export type Receiving = Readonly<{ profile: Generator['profile']; receive: string; first: string }>;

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
  requireRegtest();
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
  if (typeof receive !== 'string' || typeof first !== 'string') return false;
  try {
    return generatorFor(profile).validReceiving(receive, first);
  } catch {
    return false;
  }
}

export function acceptBackup(selected: Generator, data: unknown): Receiving {
  if (
    !exactFields(data, ['profile', 'words', 'receive', 'first']) ||
    generatorFor(data.profile) !== selected ||
    typeof data.words !== 'string' ||
    !selected.validWords(data.words) ||
    !isReceiving(data)
  )
    throw new Error('Invalid account');
  return Object.freeze({ profile: selected.profile, receive: data.receive, first: data.first });
}
