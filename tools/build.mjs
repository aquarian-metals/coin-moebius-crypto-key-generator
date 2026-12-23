import { verifiedLibraries, checkBundle } from './libraries.mjs';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

async function bundle(entry, libraries, network, define = {}) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    define: { ...define, CM_BUILD_NETWORK: JSON.stringify(network) },
    legalComments: 'none',
    minify: true,
    charset: 'ascii',
  });
  checkBundle(Object.keys(result.metafile.inputs), libraries, entry === 'src/create.worker.ts');
  return result.outputFiles[0].text.trim();
}
const digest = (text, format) => createHash('sha256').update(text).digest(format);
export async function assemble(network) {
  if (network !== 'regtest' && network !== 'mainnet')
    throw new Error('Explicit regtest or mainnet build required');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Versioned release required');
  const libraries = await verifiedLibraries();
  const worker = await bundle('src/create.worker.ts', libraries, network);
  const script = await bundle('src/main.ts', libraries, network, {
    GENERATOR_SOURCE: JSON.stringify(worker),
  });
  const fonts = new Map(Object.entries(JSON.parse(await readFile('release/fonts.json', 'utf8'))));
  let css = (await readFile('src/style.css', 'utf8')).trim();
  for (const match of css.matchAll(/url\(['"]?fonts\/([a-z0-9-]+\.woff2)['"]?\)/g)) {
    const data = await readFile('src/fonts/' + match[1]);
    if (data.toString('ascii', 0, 4) !== 'wOF2' || fonts.get(match[1]) !== digest(data, 'hex'))
      throw new Error('Unreviewed font');
    fonts.delete(match[1]);
    css = css.replace(match[0], "url('data:font/woff2;base64," + data.toString('base64') + "')");
  }
  if (fonts.size) throw new Error('Missing dashboard font');
  const references = [...css.matchAll(/url\(([^)]+)\)/gi)];
  if (
    /@import/i.test(css) ||
    references.some(
      ([, url]) =>
        !/^(['"])(?:#cm-loop-(?:back|front)|data:font\/woff2;base64,[A-Za-z0-9+/]+=*)\1$/.test(url),
    )
  )
    throw new Error('Unexpected external style reference');
  if (/<\/script/i.test(script) || /<\/style/i.test(css)) throw new Error('Invalid inline asset');
  const rules = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "img-src 'none'",
    "frame-src 'none'",
    'font-src data:',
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
  const template = await readFile('src/page.html', 'utf8');
  const page =
    network === 'mainnet'
      ? template
          .replace(' · Test mode</title>', '</title>')
          .replace('<strong class="tag">Test mode</strong>', '')
      : template;
  const html = page
    .replace('LICENSE_PLACEHOLDER', () => notices)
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
      network,
      sha256: digest(html, 'hex'),
      policy: [...rules, "frame-ancestors 'none'"].join('; '),
    },
  };
}
if (import.meta.main) {
  if (process.argv.length !== 3 || !['--regtest', '--mainnet'].includes(process.argv[2]))
    throw new Error('Choose --regtest or --mainnet');
  const network = process.argv[2].slice(2);
  const dir = network === 'mainnet' ? 'dist/mainnet' : 'dist';
  const { html, manifest } = await assemble(network);
  await mkdir(dir, { recursive: true });
  await writeFile(dir + '/index.html', html);
  await writeFile(dir + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(network, 'SHA-256', manifest.sha256);
}
