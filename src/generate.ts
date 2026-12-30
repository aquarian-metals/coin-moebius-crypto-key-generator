import { generatorFor, type Generator } from './generators.ts';
import { createBackup, verifyBackup } from './bitcoin-backup.ts';
import { createEthereumBackup, verifyEthereumBackup } from './ethereum-backup.ts';
import { createMoneroBackup, verifyMoneroBackup } from './monero-backup.ts';
import { createZanoBackup, verifyZanoBackup } from './zano-backup.ts';

type Backup = { words: string; receive: string; first: string; view?: string };
const creators = Object.freeze({
  bitcoin: { createBackup, verifyBackup },
  monero: { createBackup: createMoneroBackup, verifyBackup: verifyMoneroBackup },
  ethereum: { createBackup: createEthereumBackup, verifyBackup: verifyEthereumBackup },
  zano: { createBackup: createZanoBackup, verifyBackup: verifyZanoBackup },
} satisfies Record<
  Generator['id'],
  { createBackup: () => Backup; verifyBackup: (backup: Backup) => boolean }
>);

export function generate(profile: unknown) {
  const selected = generatorFor(profile);
  const creator = creators[selected.id];
  const backup: Backup = creator.createBackup();
  if (!creator.verifyBackup(backup)) throw new Error('Backup verification failed');
  return { profile: selected.profile, ...backup };
}

function viewOf(value: object) {
  return 'view' in value ? value.view : undefined;
}

export function matchesBackup(original: ReturnType<typeof generate>, candidate: unknown) {
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !('profile' in candidate) ||
    !('words' in candidate) ||
    !('receive' in candidate) ||
    !('first' in candidate) ||
    Object.keys(candidate).length !== Object.keys(original).length
  )
    return false;
  return (
    generatorFor(candidate.profile) === generatorFor(original.profile) &&
    viewOf(candidate) === viewOf(original) &&
    candidate.words === original.words &&
    candidate.receive === original.receive &&
    candidate.first === original.first
  );
}
