import { paintCode, questions, type Question } from './backup.ts';
import {
  generators,
  generatorFor,
  acceptBackup,
  type Generator,
  type Receiving,
} from './generators.ts';
import { disclosure, savedDetails } from './permission.ts';
import { requireNetwork, network } from './network.ts';

declare const GENERATOR_SOURCE: string;
const screen = document.querySelector<HTMLElement>('#screen')!;
const steps = document.querySelector<HTMLOListElement>('#steps')!;
type Phase = 'choose' | 'start' | 'busy' | 'backup' | 'verify' | 'review' | 'closed';
let phase: Phase = 'start';
let quiz: Question[] = [];
let copied = false;
let worker: Worker | undefined;
let workerUrl: string | undefined;
let receiving: Receiving | undefined;
let timer: number | undefined;
let feedback: number | undefined;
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
function desktopApp() {
  return location.href === 'cmsetup://localhost/' || location.href === 'https://cmsetup.localhost/';
}
const dashboardOrigin =
  network === 'mainnet' &&
  window.parent !== window &&
  window.top === window.parent &&
  window.origin === 'null' &&
  location.protocol === 'https:' &&
  /^\/crypto-direct\/generator\/[0-9a-f]{64}$/.test(location.pathname)
    ? location.origin === 'https://api.coinmoebius.com'
      ? 'https://app.coinmoebius.com'
      : location.origin === 'https://api.coinmoebius.test'
        ? 'https://app.coinmoebius.test'
        : ''
    : '';
let setupStore = '';
function eligible() {
  if (dashboardOrigin)
    return (
      window.isSecureContext &&
      !window.opener &&
      !window.name &&
      !location.search &&
      !location.hash &&
      typeof Worker === 'function' &&
      typeof crypto?.getRandomValues === 'function'
    );
  return (
    window.isSecureContext &&
    window.top === window &&
    !window.opener &&
    !window.name &&
    (location.protocol === 'file:' || !navigator.serviceWorker?.controller) &&
    !location.href.includes('?') &&
    !location.href.includes('#') &&
    (desktopApp() ||
      (location.protocol === 'http:' &&
        location.hostname === '127.0.0.1' &&
        location.href === location.origin + '/') ||
      (location.protocol === 'file:' &&
        !location.host &&
        !location.pathname.startsWith('//') &&
        location.pathname.endsWith('.html'))) &&
    typeof Worker === 'function' &&
    typeof crypto?.getRandomValues === 'function'
  );
}
function clearDisplay() {
  clearTimeout(feedback);
  for (const dialog of screen.querySelectorAll('dialog[open]'))
    (dialog as HTMLDialogElement).close();
  for (const canvas of screen.querySelectorAll('canvas')) canvas.width = canvas.height = 0;
  for (const el of screen.querySelectorAll('.words li, .choices button, pre')) el.textContent = '';
  screen.replaceChildren();
}
function reset() {
  clearTimeout(timer);
  expires = cutoff = 0;
  cleanupWorker();
  clearDisplay();
  quiz = [];
  copied = false;
  receiving = undefined;
}
function stop(heading = 'Setup closed', message = 'Nothing was saved.') {
  reset();
  phase = 'closed';
  steps.hidden = true;
  element(screen, 'h1', heading);
  element(screen, 'p', message);
  if (dashboardOrigin) {
    if (heading === 'Setup closed') window.parent.postMessage({ type: 'cancel' }, dashboardOrigin);
    return;
  }
  if (eligible()) button(screen, 'restart', 'Start over', chooseCoin);
}
function alive() {
  if ((expires && (Date.now() >= expires || performance.now() >= cutoff)) || !eligible()) {
    stop(
      'Setup closed',
      'For your privacy, we cleared this page. You can start over when you’re ready.',
    );
    return false;
  }
  if (document.hidden) return false;
  return true;
}
function screenFor(stage: Phase, step: number, heading: string, seconds: number) {
  clearTimeout(timer);
  expires = cutoff = 0;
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
      () =>
        stop(
          'Time’s up',
          'We cleared this page to keep your details private. Starting over creates a new account.',
        ),
      seconds * 1000,
    );
  }
  const title = element(screen, 'h1', heading);
  title.tabIndex = -1;
  if (!dashboardOrigin || navigator.userActivation.isActive) title.focus();
}
function actions() {
  const footer = element(screen, 'div', '', 'actions');
  button(footer, 'cancel', 'Cancel setup', () => stop(), 'secondary');
  return footer;
}
function chooseCoin() {
  reset();
  requireNetwork();
  if (!eligible())
    return stop(
      'We couldn’t start setup',
      'Open this page in a new tab. If setup still won’t open, try another browser.',
    );
  if (desktopApp() || network === 'mainnet') steps.lastElementChild!.textContent = 'Copy key';
  screenFor('choose', 0, 'Get paid straight to your wallet.', 0);
  steps.hidden = true;
  element(screen, 'p', 'Which coin would you like to accept?');
  for (const coin of generators) {
    const option = button(screen, coin.id, '', () => intro(coin), 'coin');
    const mark = document.querySelector<HTMLTemplateElement>('#' + coin.id + '-mark')!;
    element(option, 'span', '', 'symbol').append(mark.content.cloneNode(true));
    const label = element(option, 'span');
    element(label, 'strong', coin.name);
    element(label, 'small', coin.profile.asset);
    element(option, 'span', '→', 'arrow').setAttribute('aria-hidden', 'true');
  }
}
function walletList(coin: Generator) {
  const trigger = button(
    screen,
    'wallets',
    `See ${coin.name} wallets`,
    () => dialog.showModal(),
    'link',
  );
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'wallet-list');
  const dialog = element(screen, 'dialog', '', 'wallets');
  dialog.id = 'wallet-list';
  dialog.setAttribute('aria-labelledby', 'wallet-title');
  const bar = element(dialog, 'div', '', 'heading-row');
  element(bar, 'h2', 'Wallet examples').id = 'wallet-title';
  const close = button(bar, 'close-wallets', '×', () => dialog.close(), 'dialog-close');
  close.setAttribute('aria-label', 'Close');
  element(dialog, 'small', 'Test your wallet first.');
  const list = element(dialog, 'ul');
  for (const name of coin.wallets) element(list, 'li', name);
  dialog.addEventListener('close', () => trigger.focus());
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close();
  };
}
function intro(coin: Generator) {
  if (phase !== 'choose') return;
  screenFor('start', 0, `Set up ${coin.name} payments`, 0);
  element(screen, 'p', 'Payments go straight to your wallet.');
  if (network === 'mainnet') {
    element(screen, 'p', coin.restore);
    element(
      screen,
      'p',
      `Write the words on paper, in order. Never paste them into Coin Moebius. Anyone with these words can spend the ${coin.spendingUnit}.`,
      'privacy',
    );
  } else walletList(coin);
  element(screen, 'h2', 'Your recovery phrase');
  element(
    screen,
    'p',
    `Use your ${coin.wordCount}-word recovery phrase to open this account in your wallet. Only you can recover it.`,
  );
  const row = element(screen, 'div', '', 'actions');
  button(row, 'back', 'Change coin', chooseCoin, 'secondary');
  button(row, 'begin', `Create a new ${coin.name} Account`, () => begin(coin));
}
function failed() {
  stop('We couldn’t finish setup', 'We couldn’t verify the account. Please start over.');
}
function begin(coin: Generator) {
  if (phase !== 'start') return;
  screenFor('busy', 0, `Creating your ${coin.name} account`, 15);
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
    task.onmessage = (event: MessageEvent<unknown>) => {
      const { data } = event;
      if (worker !== task || phase !== 'busy') return;
      if (
        !alive() ||
        !event.isTrusted ||
        !data ||
        typeof data !== 'object' ||
        !('words' in data) ||
        typeof data.words !== 'string'
      )
        return failed();
      try {
        const details = acceptBackup(coin, data);
        const words = data.words;
        task.onmessage = (confirmation: MessageEvent<unknown>) => {
          if (worker !== task || phase !== 'busy') return;
          cleanupWorker();
          if (!alive() || !confirmation.isTrusted || confirmation.data !== true) return failed();
          receiving = details;
          showOnce(words, coin);
        };
        task.postMessage(data);
      } catch {
        failed();
      }
    };
    task.postMessage(coin.profile);
  } catch {
    failed();
  }
}
function phraseText() {
  return Array.from(screen.querySelectorAll('.words li'), (el) => el.textContent).join(' ');
}
function copyButton(row: HTMLElement, id: string, label: string) {
  const copy = element(row, 'button', '', 'copy');
  copy.type = 'button';
  copy.id = id;
  const icon = document.querySelector<HTMLTemplateElement>('#copy-icons')!;
  copy.append(icon.content.cloneNode(true));
  const caption = element(copy, 'span', 'Copy');
  caption.setAttribute('aria-live', 'polite');
  function restore() {
    clearTimeout(feedback);
    copy.classList.remove('copied');
    caption.textContent = 'Copy';
    copy.setAttribute('aria-label', label);
  }
  function success() {
    copy.classList.add('copied');
    copy.setAttribute('aria-label', 'Copied');
    caption.textContent = 'Copied';
    feedback = window.setTimeout(restore, 1500);
  }
  restore();
  return { copy, restore, success };
}
function transferControls(row: HTMLElement, coin: Generator) {
  const { copy, restore, success } = copyButton(row, 'copy', 'Copy recovery phrase');
  const qr = element(row, 'button', 'Show QR code', 'link');
  qr.type = 'button';
  qr.id = 'phone';
  qr.setAttribute('aria-haspopup', 'dialog');
  const info = element(
    screen,
    'small',
    `Your clipboard may sync. The QR code contains all ${coin.wordCount} words.`,
    'transfer-note',
  );
  info.id = 'copy-note';
  copy.setAttribute('aria-describedby', info.id);
  qr.setAttribute('aria-describedby', info.id);
  const status = element(screen, 'p', '', 'error');
  status.setAttribute('role', 'status');
  const reminder = document.querySelector<HTMLElement>('#copy-reminder')!;
  copy.onclick = async (event) => {
    if (!event.isTrusted || !copy.isConnected || copy.disabled || phase !== 'backup' || !alive())
      return;
    copy.disabled = true;
    restore();
    status.textContent = '';
    const previous = reminder.textContent;
    const pending = 'Copying may finish after you leave. Clear your clipboard when you’re done.';
    reminder.textContent = pending;
    try {
      await navigator.clipboard.writeText(phraseText());
      if (!copy.isConnected || phase !== 'backup' || !alive()) return;
      reminder.textContent =
        'Your clipboard may still hold your recovery phrase. Clear it when you’re done.';
      copied = true;
      success();
    } catch {
      if (copy.isConnected && reminder.textContent === pending) reminder.textContent = previous;
      if (copy.isConnected)
        status.textContent =
          'Your browser couldn’t copy the phrase. Record the words in order or use the QR code.';
    } finally {
      copy.disabled = false;
    }
  };
  const phone = element(screen, 'dialog', '', 'phone');
  phone.setAttribute('aria-labelledby', 'phone-title');
  element(phone, 'h2', 'Copy to your phone').id = 'phone-title';
  const canvas = element(phone, 'canvas');
  canvas.setAttribute('aria-label', 'Private recovery phrase QR code');
  button(phone, 'hide-code', 'Hide QR code', () => phone.close());
  phone.onclose = () => {
    canvas.width = canvas.height = 0;
    qr.focus();
  };
  qr.onclick = (event) => {
    if (!event.isTrusted || !qr.isConnected || phase !== 'backup' || !alive()) return;
    try {
      paintCode(canvas, phraseText());
      phone.showModal();
    } catch {
      canvas.width = canvas.height = 0;
      status.textContent = 'The QR code is unavailable. Record the words in order.';
    }
  };
}
function showOnce(words: string, coin: Generator) {
  quiz = questions(words, coin.wordCount, coin.words);
  screenFor('backup', 1, 'Your recovery phrase', 0);
  element(
    screen,
    'p',
    `Record all ${coin.wordCount} words in order. Anyone with your recovery phrase can spend your ${coin.spendingUnit}.`,
  );
  const list = element(screen, 'ol', '', 'words');
  for (const word of words.split(' ')) element(list, 'li', word);
  transferControls(element(screen, 'div', '', 'transfer'), coin);
  if (coin.restoreDate) {
    const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    element(
      screen,
      'p',
      `Restore date: ${day}. Record it with your words. Your wallet asks for it when you restore.`,
    ).id = 'restore-date';
  }
  element(screen, 'p', 'You’ll see these words only once.', 'notice');
  button(actions(), 'hide', 'Continue', startQuiz);
}
function startQuiz() {
  if (phase !== 'backup' || quiz.length !== 3 || !receiving) return failed();
  screenFor('verify', 2, 'Verify your recovery phrase', 0);
  if (!document.hidden) ask();
}
function ask() {
  const question = quiz[0];
  if (phase !== 'verify' || !question || !receiving) return failed();
  const area = element(screen, 'div', '', 'question');
  element(area, 'small', 'Question ' + (4 - quiz.length) + ' of 3');
  const title = element(area, 'h2', 'Select word #' + question.position);
  title.id = 'position';
  title.tabIndex = -1;
  title.focus();
  const options = element(area, 'div', '', 'choices');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-labelledby', title.id);
  const warning = element(area, 'p', '', 'error');
  warning.setAttribute('role', 'alert');
  question.choices.forEach((word, i) => {
    const choice = button(
      options,
      'option-' + i,
      word,
      () => {
        if (phase !== 'verify' || quiz[0] !== question) return;
        if (word !== question.answer) {
          options.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
          choice.setAttribute('aria-invalid', 'true');
          warning.textContent = 'Try again.';
          return;
        }
        quiz.shift();
        area.querySelectorAll('button').forEach((el) => {
          el.textContent = '';
        });
        area.remove();
        if (quiz.length) ask();
        else review();
      },
      'secondary',
    );
  });
  const footer = screen.querySelector('.actions');
  if (footer) screen.insertBefore(area, footer);
  else actions();
}
function review() {
  if (!receiving || phase !== 'verify' || quiz.length) return failed();
  const coin = generatorFor(receiving.profile);
  const copyOnly = !dashboardOrigin && (desktopApp() || network === 'mainnet');
  if (copyOnly) {
    screenFor('review', 3, `Add ${coin.name} to Crypto Direct`, 0);
    element(
      screen,
      'p',
      `On the Coin Moebius website, go to Providers → Crypto Direct → ${coin.name}.`,
    );
    if (network === 'mainnet') {
      element(screen, 'p', coin.check, 'privacy');
      if (coin.firstLabel) {
        element(screen, 'h2', coin.firstLabel);
        element(screen, 'pre', receiving.first).id = 'first-address';
      }
    } else element(screen, 'p', coin.manual, 'privacy');
  } else {
    screenFor('review', 3, `Review your ${coin.name} details`, 0);
    element(screen, 'p', coin.agreement, 'agreement').id = 'terms';
    if (dashboardOrigin) {
      element(screen, 'h2', 'What we save');
      element(screen, 'p', coin.saved(setupStore));
      element(screen, 'h2', 'What stays private');
      element(screen, 'p', coin.kept);
    } else element(screen, 'p', coin.privacy, 'privacy');
  }
  function copyable(
    title: string,
    label: string,
    buttonId: string,
    valueId: string,
    read: (details: Receiving) => string,
  ) {
    if (!receiving) return;
    const heading = element(screen, 'div', '', 'heading-row');
    element(heading, 'h2', title);
    const { copy, restore, success } = copyButton(heading, buttonId, 'Copy ' + label);
    element(screen, 'pre', read(receiving)).id = valueId;
    const error = element(screen, 'p', '', 'error');
    error.setAttribute('role', 'status');
    copy.onclick = async (event) => {
      if (
        !event.isTrusted ||
        !copy.isConnected ||
        copy.disabled ||
        phase !== 'review' ||
        !receiving ||
        !alive()
      )
        return;
      copy.disabled = true;
      restore();
      error.textContent = '';
      try {
        await navigator.clipboard.writeText(read(receiving));
        if (copy.isConnected && phase === 'review' && alive()) success();
      } catch {
        if (copy.isConnected) error.textContent = 'Select the key and copy it manually.';
      } finally {
        copy.disabled = false;
      }
    };
  }
  copyable(
    copyOnly || dashboardOrigin ? coin.publicLabel : coin.shortLabel,
    coin.publicLabel,
    'copy-key',
    'receiving-key',
    (details) => details.receive,
  );
  if (coin.viewLabel)
    copyable(
      coin.viewLabel,
      coin.viewLabel,
      'copy-view',
      'view-key',
      (details) => details.view ?? '',
    );
  if (copyOnly) {
    button(screen, 'done', 'Done', chooseCoin);
    return;
  }
  const technical = element(screen, 'details');
  element(technical, 'summary', 'View technical details');
  if (dashboardOrigin) {
    for (const [label, value] of [
      ['Network', coin.name],
      ['Currency', coin.profile.asset],
      ['Address format', coin.addressFormat],
      ['Access', 'View only'],
    ] as const)
      element(technical, 'p', label + ' · ' + value);
    element(technical, 'pre', receiving.first).id = 'first-address';
  } else element(technical, 'pre', JSON.stringify(savedDetails(receiving), null, 2)).id = 'record';
  const row = element(screen, 'div', '', 'actions');
  const warning = element(screen, 'dialog');
  element(warning, 'h2', 'Leave without saving?').id = 'leave-title';
  warning.setAttribute('aria-labelledby', 'leave-title');
  element(warning, 'p', 'If you change your mind, you’ll need to start setup again.');
  const options = element(warning, 'div', '', 'actions');
  button(options, 'go-back', 'Go back', () => warning.close());
  button(
    options,
    'leave',
    'Leave without saving',
    () => stop('Setup canceled', 'Nothing was saved.'),
    'secondary',
  );
  button(row, 'decline', 'I don’t agree', () => warning.showModal(), 'secondary');
  const agree = element(row, 'button', 'I agree', 'primary');
  agree.id = 'allow';
  agree.setAttribute('aria-describedby', 'terms');
  agree.type = 'button';
  agree.onclick = (event) => {
    if (
      !event.isTrusted ||
      !agree.isConnected ||
      warning.open ||
      phase !== 'review' ||
      !receiving ||
      !alive()
    )
      return;
    try {
      const approved = disclosure(receiving, true);
      reset();
      if (dashboardOrigin) {
        phase = 'closed';
        window.parent.postMessage({ type: 'approved', ...approved }, dashboardOrigin);
        return;
      }
      phase = 'closed';
      steps.hidden = true;
      element(screen, 'h1', `${coin.name} setup complete`);
      element(
        screen,
        'p',
        'This preview keeps your key on this device. No payment account was connected.',
      );
      button(screen, 'restart', 'Set up another account', chooseCoin);
    } catch {
      failed();
    }
  };
}
for (const event of ['dragover', 'drop'])
  document.addEventListener(event, (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (phase === 'review' && receiving) {
    const key = screen.querySelector('#receiving-key');
    const record = screen.querySelector('#record');
    if (key) key.textContent = document.hidden ? '' : receiving.receive;
    const view = screen.querySelector('#view-key');
    if (view) view.textContent = document.hidden ? '' : (receiving.view ?? '');
    const first = screen.querySelector('#first-address');
    if (first) first.textContent = document.hidden ? '' : receiving.first;
    if (record)
      record.textContent = document.hidden ? '' : JSON.stringify(savedDetails(receiving), null, 2);
    if (!document.hidden) alive();
    return;
  }
  if (phase === 'verify') {
    if (document.hidden) {
      const section = screen.querySelector('.question');
      section?.querySelectorAll('button').forEach((el) => {
        el.textContent = '';
      });
      section?.remove();
    } else if (alive() && !screen.querySelector('.question')) ask();
    return;
  }
  if (document.hidden && phase === 'backup' && copied) {
    startQuiz();
    return;
  }
  if (document.hidden && phase !== 'choose' && phase !== 'start' && phase !== 'closed') stop();
  else if (!document.hidden) alive();
});
window.addEventListener('pagehide', () => stop());
window.addEventListener('pageshow', (e) => {
  if (e.persisted) stop();
});
window.addEventListener('hashchange', () => stop());
function fromThisPage(source: unknown) {
  return typeof source === 'string' && source.includes(location.href);
}
window.addEventListener('error', (e) => {
  if (!fromThisPage(e.filename) && !fromThisPage(e.error?.stack)) return;
  e.preventDefault();
  failed();
});
window.addEventListener('unhandledrejection', (e) => {
  if (!fromThisPage(e.reason?.stack)) return;
  e.preventDefault();
  failed();
});
if (dashboardOrigin && eligible()) {
  document.documentElement.classList.add('embedded');
  screen.replaceChildren();
  window.addEventListener('message', (event: MessageEvent) => {
    if (
      !event.isTrusted ||
      event.source !== window.parent ||
      event.origin !== dashboardOrigin ||
      event.data?.type !== 'setup' ||
      phase !== 'start' ||
      !alive()
    )
      return;
    const coin = generators.find((item) => item.profile.asset === event.data.asset);
    if (
      !coin ||
      typeof event.data.store !== 'string' ||
      !event.data.store ||
      event.data.store.length > 256
    )
      return failed();
    setupStore = event.data.store;
    new ResizeObserver(() =>
      window.parent.postMessage(
        { type: 'resize', height: Math.ceil(document.body.getBoundingClientRect().height) },
        dashboardOrigin,
      ),
    ).observe(document.body);
    begin(coin);
  });
} else chooseCoin();
