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
  if (!el('#bitcoin') || !el('.credits')) return end('CM_START');
  if (
    window.__TAURI__ ||
    window.opener ||
    !el('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")
  )
    return end('CM_POLICY');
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
  if (positions.size !== 3 || el('.words') || !el('#receiving-key')?.innerText.startsWith('tpub'))
    return end('CM_REVIEW');
  el('#decline').click();
  if (!el('dialog[open]')) return end('CM_REVIEW');
  end('CM_PASS');
})().catch(() => (document.title = 'CM_REVIEW'));
