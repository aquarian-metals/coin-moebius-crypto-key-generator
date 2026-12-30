const metadataLicense = (name) => (name === 'qr' ? '(MIT OR Apache-2.0)' : 'MIT');
import { readFile, writeFile } from 'node:fs/promises';

const wordLists = [
  {
    title: 'Monero English word list',
    credit:
      '[The Monero Project](https://github.com/monero-project/monero) · Supplies the words of the Monero recovery phrase · BSD-3-Clause',
    license: 'src/monero-words-LICENSE.txt',
  },
  {
    title: 'Zano word list',
    credit:
      '[The Monero Project, as shipped in Zano](https://github.com/hyle-team/zano/blob/master/src/common/mnemonic-encoding.cpp) · Supplies the words of the Zano recovery phrase · BSD-3-Clause',
    license: 'src/zano-words-LICENSE.txt',
  },
];

export async function libraryNotices(policy, lock) {
  const sections = [
    '# Open-source libraries',
    'Generated from [the reviewed dependencies](release/libraries.json) and their license files. Run `npm run credits` to refresh.',
  ];
  const included = new Set();
  for (const [folder, meta] of Object.entries(lock.packages)) {
    if (!folder || meta.dev) continue;
    const name = folder.split('node_modules/').at(-1);
    if (included.has(name)) continue;
    if (
      !/^node_modules\/(?:@[a-z0-9-]+\/)?[a-z0-9-]+(?:\/node_modules\/(?:@[a-z0-9-]+\/)?[a-z0-9-]+)*$/.test(
        folder,
      )
    )
      throw new Error('Invalid dependency path');
    const row = policy.packages.find((p) => p.name === name);
    const author = row
      ? '[' + row.author + '](' + row.source + ') · ' + row.role + ' · ' + row.license
      : '';
    const license = (
      await readFile(folder + '/' + (name === 'qr' ? 'LICENSE-MIT' : 'LICENSE'), 'utf8')
    ).trim();
    if (!license) throw new Error('Missing license for ' + name);
    sections.push(
      ['## ' + name + ' ' + meta.version, author, '```text\n' + license + '\n```']
        .filter(Boolean)
        .join('\n\n'),
    );
    included.add(name);
  }
  for (const list of wordLists) {
    const license = (await readFile(list.license, 'utf8')).trim();
    if (!license) throw new Error('Missing license for the ' + list.title);
    sections.push(['## ' + list.title, list.credit, '```text\n' + license + '\n```'].join('\n\n'));
  }
  for (const name of ['cinzel', 'lato', 'jetbrainsmono']) {
    const notice = await readFile('src/fonts/' + name + '-OFL.txt', 'utf8');
    sections.push(notice.trim());
  }
  return sections.join('\n\n') + '\n';
}

export async function verifiedLibraries(refresh = false) {
  const read = (path) => readFile(path, 'utf8').then(JSON.parse);
  const policy = await read('release/libraries.json');
  const pkg = await read('package.json');
  const lock = await read('package-lock.json');
  const notices = await libraryNotices(policy, lock);
  assertLibraries(policy, pkg, lock, notices);
  for (const entry of policy.packages) {
    const installed = await read('node_modules/' + entry.name + '/package.json');
    if (
      installed.name !== entry.name ||
      installed.version !== entry.version ||
      installed.license !== metadataLicense(entry.name) ||
      installed.repository.url.replace(/^git\+/, '').replace(/\.git$/, '') !== entry.source
    )
      throw new Error('Unexpected installed library: ' + entry.name);
  }
  if (refresh) await writeFile('THIRD-PARTY-NOTICES.md', notices);
  else if (notices !== (await readFile('THIRD-PARTY-NOTICES.md', 'utf8')))
    throw new Error('Run npm run credits and review the changes');
  return policy;
}
export function assertLibraries(policy, pkg, lock, notices) {
  const list = policy.packages;
  const expected = Object.keys(pkg.dependencies).sort();
  if (
    JSON.stringify(policy.networks) !== '["regtest","mainnet"]' ||
    JSON.stringify(policy.coins) !== '["BTC","XMR","ETH","ZANO"]' ||
    JSON.stringify(policy.formats) !==
      '["BIP39/BIP32/BIP84","Monero 25-word seed","BIP39/BIP32/BIP44","Zano 26-word seed"]' ||
    !list.length ||
    JSON.stringify(list.map((row) => row.name).sort()) !== JSON.stringify(expected)
  )
    throw new Error('Unreviewed library');
  for (const [path, meta] of Object.entries(lock.packages)) {
    if (!path || meta.dev) continue;
    const name = path.split('node_modules/').at(-1);
    const entry = list.find((p) => p.name === name) ?? policy.support[name];
    if (
      !entry ||
      meta.license !== metadataLicense(name) ||
      entry.integrity !== meta.integrity ||
      entry.version !== meta.version ||
      !notices.includes('## ' + name + ' ' + meta.version + '\n')
    )
      throw new Error('Unreviewed package: ' + name);
  }
  for (const row of list) {
    const p = lock.packages['node_modules/' + row.name];
    if (
      !p ||
      pkg.dependencies[row.name] !== row.version ||
      p.version !== row.version ||
      p.integrity !== row.integrity ||
      !/^sha512-/.test(row.integrity) ||
      p.license !== metadataLicense(row.name) ||
      row.license !== 'MIT' ||
      !/^https:\/\/github\.com\/[\w-]+\/[\w-]+$/.test(row.source) ||
      !row.author ||
      !row.role ||
      !notices.includes('## ' + row.name + ' ' + row.version + '\n')
    )
      throw new Error('Missing credit or unreviewed dependency: ' + row.name);
  }
}
export function checkBundle(inputs, libraries, worker) {
  const reviewed = new Set([
    ...libraries.packages.map((p) => p.name),
    ...Object.keys(libraries.support),
  ]);
  const actual = new Set();
  for (const raw of inputs) {
    const name = raw.replaceAll('\\', '/');
    if (name.startsWith('src/')) continue;
    const chain = name.split('/node_modules/');
    const leaf = chain.length === 1 ? name : 'node_modules/' + chain.at(-1);
    const hit = leaf.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//);
    if (
      !hit ||
      !reviewed.has(hit[1]) ||
      chain.length > 2 ||
      (chain.length === 2 &&
        (hit[1] !== '@noble/hashes' || !reviewed.has(chain[0].slice('node_modules/'.length))))
    )
      throw new Error('Unexpected code in the generator: ' + name);
    actual.add(hit[1]);
  }
  if (worker && libraries.packages.some((p) => p.name.startsWith('@scure/') && !actual.has(p.name)))
    throw new Error('Missing reviewed Bitcoin implementation');
}

if (import.meta.main) await verifiedLibraries(true);
