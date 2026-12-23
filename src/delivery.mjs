import page from './index.html';
import approvedDigest from './expected.txt';
import address from './address.txt';

const protections = {
  'Cache-Control': 'no-store, no-transform',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=(self)',
};

function reject(status) {
  return new Response(null, {
    status,
    headers: {
      ...protections,
      'Content-Security-Policy':
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}

export default {
  async fetch(request) {
    if (
      !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/$/.test(address) ||
      request.url !== address ||
      request.method !== 'GET' ||
      request.headers.has('Range') ||
      request.headers.has('Upgrade') ||
      request.headers.has('Service-Worker') ||
      (request.headers.has('Sec-Fetch-Dest') &&
        request.headers.get('Sec-Fetch-Dest') !== 'document')
    )
      return reject(404);
    try {
      const hash = await crypto.subtle.digest('SHA-256', page);
      const actual = Array.from(new Uint8Array(hash), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      if (actual !== approvedDigest) return reject(503);
      const html = new TextDecoder('utf-8', { fatal: true }).decode(page);
      const policy = html.match(
        /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/,
      )?.[1];
      if (!policy) return reject(503);
      return new Response(page, {
        headers: {
          ...protections,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': policy + "; frame-ancestors 'none'",
        },
      });
    } catch {
      return reject(503);
    }
  },
};
