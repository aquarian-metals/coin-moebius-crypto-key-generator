import { generate, matchesBackup } from './generate.ts';

globalThis.onmessage = (event: MessageEvent<unknown>) => {
  globalThis.onmessage = null;
  try {
    if (!event.isTrusted) throw new Error('Untrusted request');
    const backup = generate(event.data);
    globalThis.onmessage = (receipt: MessageEvent<unknown>) => {
      globalThis.onmessage = null;
      try {
        globalThis.postMessage(receipt.isTrusted && matchesBackup(backup, receipt.data));
      } catch {
        globalThis.postMessage(false);
      }
    };
    globalThis.postMessage(backup);
  } catch {
    globalThis.postMessage(null);
  }
};
