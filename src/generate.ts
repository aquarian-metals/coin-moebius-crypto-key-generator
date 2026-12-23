import { generatorFor, type Generator } from './generators.ts';
import { createBackup, verifyBackup } from './bitcoin-backup.ts';

type Backup = { words: string; receive: string; first: string };
const creators = Object.freeze({
  bitcoin: { createBackup, verifyBackup },
} satisfies Record<
  Generator['id'],
  { createBackup: () => Backup; verifyBackup: (backup: Backup) => boolean }
>);

export function generate(profile: unknown) {
  const selected = generatorFor(profile);
  const creator = creators[selected.id];
  const backup = creator.createBackup();
  if (!creator.verifyBackup(backup)) throw new Error('Backup verification failed');
  return { profile: selected.profile, ...backup };
}

export function matchesBackup(original: ReturnType<typeof generate>, candidate: unknown) {
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !('profile' in candidate) ||
    !('words' in candidate) ||
    !('receive' in candidate) ||
    !('first' in candidate) ||
    Object.keys(candidate).length !== 4
  )
    return false;
  return (
    generatorFor(candidate.profile) === generatorFor(original.profile) &&
    candidate.words === original.words &&
    candidate.receive === original.receive &&
    candidate.first === original.first
  );
}
