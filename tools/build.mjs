import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

async function bundle(entry, define = {}) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    define: { ...define, CM_BUILD_NETWORK: JSON.stringify('regtest') },
    legalComments: 'none',
    minify: true,
    charset: 'ascii',
  });
  return result.outputFiles[0].text.trim();
}
const digest = (text, format) => createHash('sha256').update(text).digest(format);
export async function assemble(network) {
  if (network !== 'regtest') throw new Error('Explicit regtest build required');
  const worker = await bundle('src/create.worker.ts');
  const script = await bundle('src/main.ts', { GENERATOR_SOURCE: JSON.stringify(worker) });
  const css = (await readFile('src/style.css', 'utf8')).trim();
  if (/<\/script/i.test(script) || /<\/style/i.test(css)) throw new Error('Invalid inline asset');
  const rules = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "img-src 'none'",
    "frame-src 'none'",
    'worker-src blob:',
    "script-src 'sha256-" + digest(script, 'base64') + "'",
    "style-src 'sha256-" + digest(css, 'base64') + "'",
  ];
  const html = (await readFile('src/page.html', 'utf8'))
    .replace('POLICY_PLACEHOLDER', () => rules.join('; '))
    .replace(/<style>\s*<\/style>/, () => '<style>' + css + '</style>')
    .replace(/<script>\s*<\/script>/, () => '<script>' + script + '</script>');
  if (
    !html.includes('<script>' + script + '</script>') ||
    !html.includes('<style>' + css + '</style>')
  )
    throw new Error('Invalid page template');
  return {
    html,
    manifest: {
      network: 'regtest',
      sha256: digest(html, 'hex'),
      policy: [...rules, "frame-ancestors 'none'"].join('; '),
    },
  };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || process.argv[2] !== '--regtest')
    throw new Error('Use --regtest only');
  const { html, manifest } = await assemble('regtest');
  await mkdir('dist', { recursive: true });
  await writeFile('dist/index.html', html);
  await writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log('Regtest only. SHA-256', manifest.sha256);
}
