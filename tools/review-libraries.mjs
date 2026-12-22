import { verifiedLibraries } from './libraries.mjs';
const policy = await verifiedLibraries();
for (const row of policy.packages) {
  const registry = 'https://registry.npmjs.org/' + encodeURIComponent(row.name);
  const response = await fetch(registry, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('Cannot check ' + row.name);
  const data = await response.json();
  const latest = data['dist-tags'].latest;
  const selected = data.versions[row.version];
  const date = data.time[row.version].slice(0, 10);
  if (
    data.name !== row.name ||
    !selected ||
    selected.deprecated ||
    row.integrity !== selected.dist.integrity ||
    date !== row.published
  )
    throw new Error('Check the source for ' + row.name);
  const age = Math.floor((Date.now() - Date.parse(data.time[latest])) / 86400000);
  console.log(row.name, row.version, date, row.license, row.source);
  if (latest !== row.version || age > 365) {
    console.error('Review upstream changes and maintenance for ' + row.name + ' before release');
    process.exitCode = 1;
  }
}
