const metadataLicense = (name) => (name === 'qr' ? '(MIT OR Apache-2.0)' : 'MIT');
import { readFile } from 'node:fs/promises';

export async function verifiedLibraries() {
  const read = (path) => readFile(path, 'utf8').then(JSON.parse);
  const policy = await read('release/bitcoin-libraries.json');
  const pkg = await read('package.json');
  const lock = await read('package-lock.json');
  const notices = await readFile('THIRD-PARTY-NOTICES.md', 'utf8');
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
  return policy;
}
export function assertLibraries(policy, pkg, lock, notices) {
  const list = policy.packages;
  const expected = ['@scure/bip32', '@scure/bip39', '@scure/btc-signer', 'qr'];
  if (
    policy.network !== 'regtest' ||
    policy.coin !== 'BTC' ||
    policy.format !== 'BIP39/BIP32/BIP84' ||
    JSON.stringify(Object.keys(pkg.dependencies).sort()) !== JSON.stringify(expected) ||
    JSON.stringify(list.map((row) => row.name).sort()) !== JSON.stringify(expected)
  )
    throw new Error('Unreviewed Bitcoin library');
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
  const reviewed = new Set(
    libraries.packages
      .map((row) => row.name)
      .concat(['@scure/base', '@noble/curves', '@noble/hashes', 'micro-packed']),
  );
  const actual = new Set();
  for (const raw of inputs) {
    const name = raw.replaceAll('\\', '/');
    if ((!worker && name === '<define:BTC_LIBRARIES>') || name.startsWith('src/')) continue;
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
