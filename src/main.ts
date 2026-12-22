import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { disclosure, isReceiving, type Receiving } from './permission.ts';
import { requireRegtest } from './regtest.ts';

declare const GENERATOR_SOURCE: string;
const screen = document.querySelector<HTMLElement>('#screen')!;
const steps = document.querySelector<HTMLOListElement>('#steps')!;
type Phase = 'start' | 'busy' | 'backup' | 'match' | 'review' | 'exported' | 'closed';
let phase: Phase = 'start';
let worker: Worker | undefined;
let workerUrl: string | undefined;
let receiving: Receiving | undefined;
let checked = '';
let timer: number | undefined;
let expires = 0;
let cutoff = 0;

function element<T extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: T,
  text = '',
  name = '',
) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (name) el.className = name;
  parent.append(el);
  return el;
}
function button(parent: HTMLElement, id: string, text: string, fn: () => void, kind = 'primary') {
  const b = element(parent, 'button', text, kind);
  b.type = 'button';
  b.id = id;
  b.onclick = () => {
    if (!b.disabled && b.isConnected && alive()) fn();
  };
  return b;
}
function cleanupWorker() {
  worker?.terminate();
  worker = undefined;
  if (workerUrl) URL.revokeObjectURL(workerUrl);
  workerUrl = undefined;
}
function eligible() {
  return (
    window.isSecureContext &&
    window.top === window &&
    !window.opener &&
    location.protocol === 'http:' &&
    location.hostname === '127.0.0.1' &&
    location.pathname === '/' &&
    !location.search &&
    !location.hash &&
    typeof Worker === 'function' &&
    typeof crypto?.getRandomValues === 'function'
  );
}
function clearDisplay() {
  for (const field of screen.querySelectorAll('input')) field.value = '';
  for (const el of screen.querySelectorAll('.words li, pre')) el.textContent = '';
  screen.replaceChildren();
}
function reset() {
  clearTimeout(timer);
  expires = cutoff = 0;
  cleanupWorker();
  clearDisplay();
  receiving = undefined;
  checked = '';
}
function stop(
  heading = 'Setup closed',
  message = 'This page has discarded the setup. Keep any backup private. Never use these test words for real funds.',
) {
  reset();
  phase = 'closed';
  steps.hidden = true;
  element(screen, 'h1', heading);
  element(screen, 'p', message);
  if (eligible()) button(screen, 'restart', 'Start a new test', intro);
}
function alive() {
  if ((expires && (Date.now() >= expires || performance.now() >= cutoff)) || !eligible()) {
    stop('Setup closed', 'The test expired or this page changed. Start a new test.');
    return false;
  }
  if (document.hidden) return false;
  return true;
}
function screenFor(stage: Phase, step: number, heading: string, seconds: number) {
  clearTimeout(timer);
  clearDisplay();
  phase = stage;
  steps.hidden = false;
  Array.from(steps.children).forEach((item, i) => {
    if (i === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.classList.toggle('done', i < step);
  });
  if (seconds) {
    expires = Date.now() + seconds * 1000;
    cutoff = performance.now() + seconds * 1000;
    timer = window.setTimeout(
      () => stop('Test expired', 'The session has been cleared. Start again if needed.'),
      seconds * 1000,
    );
  }
  const title = element(screen, 'h1', heading);
  title.tabIndex = -1;
  title.focus();
}
function actions() {
  const footer = element(screen, 'div', '', 'actions');
  button(footer, 'cancel', 'Cancel setup', () => stop(), 'secondary');
  return footer;
}
function intro() {
  reset();
  requireRegtest();
  if (!eligible())
    return stop('Local tests only', 'Open the loopback test server in a separate tab.');
  screenFor('start', 0, 'Set up Bitcoin payments', 0);
  element(
    screen,
    'p',
    'Create a disposable Bitcoin account in this browser. You’ll need paper and a separate wallet that supports Bitcoin Core regtest.',
  );
  element(
    screen,
    'p',
    'Never send real bitcoin or reuse these words. The same recovery words could also control real funds in another wallet.',
    'notice',
  );
  const list = element(screen, 'ol', '', 'plan');
  for (const [label, description] of [
    ['Write down 12 words', 'This page shows them once and never sends them anywhere.'],
    [
      'Check the first address',
      'Restore in your test wallet and compare its first receiving address.',
    ],
    [
      'Review what you share',
      'Choose whether to show the public receiving details here. Nothing is sent to a server.',
    ],
  ] as const) {
    const item = element(list, 'li');
    element(item, 'strong', label);
    element(item, 'p', description);
  }
  const more = element(screen, 'details');
  element(more, 'summary', 'Test wallet settings');
  element(
    more,
    'p',
    "BIP39 English, no passphrase. Native SegWit, account 0. First address at m/84'/1'/0'/0/0. Only bcrt1q addresses work.",
  );
  button(screen, 'begin', 'Create test account', begin);
}
function failed() {
  stop(
    'Could not finish setup',
    'The safety checks failed. No account information was shared. Start a new test.',
  );
}
function begin() {
  if (phase !== 'start') return;
  screenFor('busy', 0, 'Preparing your test account', 15);
  element(screen, 'div', '', 'skeleton').setAttribute('aria-hidden', 'true');
  actions();
  try {
    workerUrl = URL.createObjectURL(new Blob([GENERATOR_SOURCE], { type: 'text/javascript' }));
    const task = new Worker(workerUrl);
    worker = task;
    task.onerror = (event) => {
      event.preventDefault();
      if (worker === task) failed();
    };
    task.onmessageerror = () => {
      if (worker === task) failed();
    };
    task.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (worker !== task || phase !== 'busy') return;
      cleanupWorker();
      if (
        !alive() ||
        !isReceiving(data) ||
        !('words' in data) ||
        typeof data.words !== 'string' ||
        !/^([a-z]+ ){11}[a-z]+$/.test(data.words) ||
        !validateMnemonic(data.words, wordlist)
      )
        return failed();
      receiving = Object.freeze({ first: data.first, receive: data.receive });
      showOnce(data.words);
    };
  } catch {
    failed();
  }
}
function showOnce(words: string) {
  screenFor('backup', 1, 'Write down your 12 words', 180);
  element(
    screen,
    'p',
    'Write them in order on paper. Keep them private. Anyone with these words can spend from this account.',
  );
  element(
    screen,
    'p',
    'This backup disappears in three minutes or when you leave this tab. Hide it before switching to your test wallet.',
    'notice',
  );
  const list = element(screen, 'ol', '', 'words');
  for (const word of words.split(' ')) element(list, 'li', word);
  const label = element(screen, 'label', '', 'check');
  const check = element(label, 'input');
  check.type = 'checkbox';
  check.id = 'written';
  label.append('I wrote down all 12 test words in order.');
  const next = button(actions(), 'hide', 'Hide words and continue', match);
  next.disabled = true;
  check.onchange = () => {
    next.disabled = !check.checked;
  };
}
function match() {
  if (!receiving) return failed();
  screenFor('match', 2, 'Check your first address', 600);
  element(
    screen,
    'p',
    'Restore the paper backup in your separate regtest wallet. Choose Bitcoin, then Receive. Use the first native SegWit address for account 0.',
  );
  element(
    screen,
    'p',
    'Enter only a public regtest address here. Never enter recovery words or a private key.',
    'notice',
  );
  const label = element(screen, 'label', 'First receiving address');
  label.htmlFor = 'address';
  const input = element(screen, 'input');
  input.id = 'address';
  input.type = 'text';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.placeholder = 'bcrt1q…';
  input.maxLength = 44;
  const error = element(screen, 'p', '', 'error');
  error.setAttribute('role', 'alert');
  const check = button(actions(), 'compare', 'Check address', () => {
    const value = input.value;
    input.value = '';
    if (!receiving || value !== receiving.first) {
      error.textContent =
        'That address doesn’t match. Check the network, account and first address. Nothing was shared.';
      check.disabled = true;
      input.focus();
      return;
    }
    checked = value;
    review();
  });
  check.disabled = true;
  input.oninput = () => {
    if (!'bcrt1q'.startsWith(input.value) && !/^bcrt1q[a-z0-9]{0,38}$/.test(input.value)) {
      input.value = '';
      check.disabled = true;
      error.textContent = 'Enter only a public regtest address starting with bcrt1q.';
      return;
    }
    check.disabled = input.value.length !== 44;
    error.textContent = '';
  };
  input.onpaste = (event) => {
    event.preventDefault();
    const value = event.clipboardData?.getData('text/plain').trim() ?? '';
    input.value = /^bcrt1q[a-z0-9]{38}$/.test(value) ? value : '';
    check.disabled = !input.value;
    error.textContent = input.value
      ? ''
      : 'Paste only a public regtest address starting with bcrt1q.';
  };
  input.ondrop = (event) => event.preventDefault();
  input.onkeydown = (event) => {
    if (event.key === 'Enter') check.click();
  };
  element(screen, 'small', 'You have 10 minutes. If the tab closes, this test cannot resume.');
}
function review() {
  if (!receiving || checked !== receiving.first) return failed();
  screenFor('review', 3, 'Your first address matches', 300);
  element(screen, 'pre', checked);
  element(screen, 'h2', 'Show the receiving details?');
  element(
    screen,
    'p',
    'This will display the Bitcoin regtest public receiving key and address format on this device. Anyone with the key can follow past and future incoming activity on this branch.',
  );
  element(
    screen,
    'p',
    'The record contains no recovery words or spending keys. Nothing is uploaded.',
    'notice',
  );
  const row = element(screen, 'div', '', 'actions');
  button(
    row,
    'decline',
    'Don’t share',
    () => stop('Nothing shared', 'No public record was exported. Keep your backup private.'),
    'secondary',
  );
  button(row, 'allow', 'Show receiving details', () => {
    if (phase !== 'review' || !receiving) return failed();
    try {
      const record = disclosure(receiving, checked, true);
      reset();
      screenFor('exported', 3, 'Receiving details', 120);
      element(
        screen,
        'p',
        'For a local regtest watcher only. Only share this key with someone you trust to see incoming payments. Close this page when you finish.',
      );
      element(screen, 'pre', JSON.stringify(record, null, 2)).id = 'record';
      element(screen, 'small', 'The record will close in two minutes or when you leave the tab.');
      button(screen, 'close', 'Clear and close', () => stop());
    } catch {
      failed();
    }
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase !== 'match' && phase !== 'start' && phase !== 'closed') stop();
  else if (!document.hidden) alive();
});
window.addEventListener('pagehide', () => stop());
window.addEventListener('pageshow', (e) => {
  if (e.persisted) stop();
});
window.addEventListener('hashchange', () => stop());
window.addEventListener('error', (e) => {
  e.preventDefault();
  failed();
});
window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault();
  failed();
});
intro();
