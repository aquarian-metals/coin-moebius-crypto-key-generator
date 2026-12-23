(async () => {
  const el = (selector) => document.querySelector(selector);
  const end = (value) => {
    document.title = value;
  };
  const wait = () => new Promise((resolve) => setTimeout(resolve, 60));
  for (let i = 0; i < 80 && document.hidden; i++) await wait();
  if (document.hidden) return end('CM_HIDDEN');
  if (!window.isSecureContext) return end('CM_NO_SECURE');
  if (!['cmsetup://localhost/', 'https://cmsetup.localhost/'].includes(location.href))
    return end('CM_ORIGIN');
  if (!el('#bitcoin') || el('.credits, .later, footer, #screen details')) return end('CM_START');
  if (
    window.__TAURI__ ||
    window.opener ||
    !el('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")
  )
    return end('CM_POLICY');
  const fonts = await Promise.all(
    ['700 25px Cinzel', '400 16px Lato', '700 16px Lato', '400 13px "JetBrains Mono"'].map((face) =>
      document.fonts.load(face),
    ),
  );
  const family = (s) =>
    getComputedStyle(el(s))
      .fontFamily.split(',')[0]
      .replaceAll('"', '')
      .replaceAll("'", '')
      .toLowerCase();
  if (
    fonts.some((set) => !set.length || set.some((font) => font.status !== 'loaded')) ||
    family('h1') !== 'cinzel' ||
    family('#bitcoin') !== 'lato' ||
    !el('.brand .coin-logo__node')
  )
    return end('CM_STYLE');
  el('#bitcoin').click();
  el('#begin').click();
  for (let i = 0; i < 240 && !el('#hide'); i++) await wait();
  if (!el('#hide')) return end('CM_RANDOM');
  const words = Array.from(document.querySelectorAll('.words li'), (x) => x.textContent);
  if (words.length !== 12) return end('CM_RANDOM');
  el('#hide').click();
  const positions = new Set();
  for (let i = 0; i < 3; i++) {
    const index = Number(el('#position').innerText.split('#').pop()) - 1;
    positions.add(index);
    Array.from(document.querySelectorAll('.choices button'))
      .find((x) => x.textContent === words[index])
      .click();
  }
  words.fill('');
  const live = el('.tag').innerText === 'Real Bitcoin';
  if (live && !/^bc1q[0-9a-z]{38}$/.test(el('#first-address')?.innerText ?? ''))
    return end('CM_REVIEW');
  if (
    positions.size !== 3 ||
    el('.words') ||
    !el('#receiving-key')?.innerText.startsWith(live ? 'xpub' : 'tpub')
  )
    return end('CM_REVIEW');
  if (!el('#copy-key') || el('#allow, #decline, #terms, #record, #copy, #phone'))
    return end('CM_REVIEW');
  if (
    !live &&
    ![
      'Providers → Crypto Direct → Bitcoin',
      'Already have your public receiving key? Enter it manually.',
      'I agree and save',
    ].every((label) => el('#screen').innerText.includes(label))
  )
    return end('CM_REVIEW');
  if (family('#receiving-key') !== 'jetbrains mono') return end('CM_STYLE');
  el('#done').click();
  if (!el('#bitcoin') || el('#receiving-key, .words, #copy-key')) return end('CM_REVIEW');
  end('CM_PASS');
})().catch(() => (document.title = 'CM_REVIEW'));
