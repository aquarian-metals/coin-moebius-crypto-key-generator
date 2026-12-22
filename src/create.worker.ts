import { createBackup } from './account.ts';

try {
  globalThis.postMessage(createBackup());
} catch {
  globalThis.postMessage(null);
}
