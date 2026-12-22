import { verifiedLibraries, checkBundle } from './libraries.mjs';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

async function bundle(entry, libraries, define = {}) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    define: { ...define, CM_BUILD_NETWORK: JSON.stringify('regtest') },
    legalComments: 'none',
    minify: true,
    charset: 'ascii',
  });
  checkBundle(Object.keys(result.metafile.inputs), libraries, entry === 'src/create.worker.ts');
  return result.outputFiles[0].text.trim();
}
const digest = (text, format) => createHash('sha256').update(text).digest(format);
export async function assemble(network) {
  if (network !== 'regtest') throw new Error('Explicit regtest build required');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  if (!/^\d+\.\d+\.\d+-regtest\.\d+$/.test(version)) throw new Error('Regtest release required');
  const libraries = await verifiedLibraries();
  const worker = await bundle('src/create.worker.ts', libraries);
  const script = await bundle('src/main.ts', libraries, {
    BTC_LIBRARIES: JSON.stringify(
      libraries.packages.map(({ name, role, author, version, license, source }) => ({
        name,
        role,
        author,
        version,
        license,
        source,
      })),
    ),
    GENERATOR_SOURCE: JSON.stringify(worker),
  });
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
  const notices = (
    await Promise.all(['LICENSE', 'THIRD-PARTY-NOTICES.md'].map((file) => readFile(file, 'utf8')))
  )
    .join('\n')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  const html = (await readFile('src/page.html', 'utf8'))
    .replace('LICENSE_PLACEHOLDER', () => notices)
    .replace('VERSION_PLACEHOLDER', version.split('-')[0])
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
      version,
      network: 'regtest',
      sha256: digest(html, 'hex'),
      policy: [...rules, "frame-ancestors 'none'"].join('; '),
    },
  };
}
if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== '--regtest')
    throw new Error('Use --regtest only');
  const { html, manifest } = await assemble('regtest');
  await mkdir('dist', { recursive: true });
  await writeFile('dist/index.html', html);
  await writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log('Regtest only. SHA-256', manifest.sha256);
}
