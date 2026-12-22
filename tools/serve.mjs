import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function start(port = 0) {
  const html = await readFile('dist/index.html');
  const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
  if (
    manifest.network !== 'regtest' ||
    createHash('sha256').update(html).digest('hex') !== manifest.sha256
  )
    throw new Error('Build check failed');
  const server = createServer((request, response) => {
    const allowed =
      request.headers.host === '127.0.0.1:' + server.address().port &&
      request.url === '/' &&
      request.method === 'GET';
    response.writeHead(allowed ? 200 : 404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': manifest.policy,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy':
        'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=()',
    });
    response.end(allowed ? html : undefined);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await start(process.argv.includes('--ephemeral') ? 0 : 4178);
  console.log('http://127.0.0.1:' + server.address().port + '/');
}
