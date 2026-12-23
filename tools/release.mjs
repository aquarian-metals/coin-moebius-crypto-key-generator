import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const digest = (data) => createHash('sha256').update(data).digest('hex');

export async function approvedRelease(file, network = 'regtest') {
  if (!['regtest', 'mainnet'].includes(network)) throw new Error('Unknown network');
  const dir = network === 'mainnet' ? 'dist/mainnet' : 'dist';
  file ??= dir + '/index.html';
  const html = await readFile(file);
  const manifest = JSON.parse(await readFile(dir + '/manifest.json', 'utf8'));
  if (manifest.network !== network || manifest.sha256 !== digest(html))
    throw new Error('Build check failed');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const approved = JSON.parse(await readFile('release/' + network + '.json', 'utf8'));
  const worker = await readFile('src/delivery.mjs');
  const policy = html
    .toString('utf8')
    .match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/)?.[1];
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    approved.version !== version ||
    manifest.version !== version ||
    approved.network !== network ||
    approved.sha256 !== manifest.sha256 ||
    approved.workerSha256 !== digest(worker) ||
    !policy ||
    manifest.policy !== policy + "; frame-ancestors 'none'"
  )
    throw new Error('Release check failed');
  return { worker, html, manifest };
}

if (import.meta.main) {
  const { manifest } = await (process.argv[2] === '--mainnet'
    ? approvedRelease(undefined, 'mainnet')
    : approvedRelease(process.argv[2]));
  console.log(
    'Verified',
    manifest.version,
    manifest.network,
    'HTML and Worker. HTML SHA-256',
    manifest.sha256,
  );
}
