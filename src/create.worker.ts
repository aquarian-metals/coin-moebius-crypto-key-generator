import { createBackup, verifyBackup } from './account.ts';

try {
  const backup = createBackup();
  globalThis.postMessage(verifyBackup(backup) ? backup : null);
} catch {
  globalThis.postMessage(null);
}
