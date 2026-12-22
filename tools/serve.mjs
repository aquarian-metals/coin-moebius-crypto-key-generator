import workerd from 'workerd';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvedRelease, digest } from './release.mjs';

export function configuration(port, pin) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[a-f0-9]{64}$/.test(pin))
    throw new Error('Invalid local release configuration');
  return `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "setup", worker = (
      modules = [
        (name = "delivery.mjs", esModule = embed "delivery.mjs"),
        (name = "index.html", data = embed "index.html"),
        (name = "expected.txt", text = "${pin}"),
        (name = "address.txt", text = "http://127.0.0.1:${port}/")
      ],
      compatibilityDate = "2026-12-01"
    )),
    (name = "internet", network = (allow = [], deny = ["0.0.0.0/0", "::/0"]))
  ],
  sockets = [(name = "http", address = "127.0.0.1:${port}", http = (), service = "setup")]
);
`;
}

export async function localPort() {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  return port;
}

export function checkResponse(response, bytes, manifest) {
  const headers = {
    'content-length': String(bytes.byteLength),
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': manifest.policy,
    'cache-control': 'no-store, no-transform',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'permissions-policy':
      'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=(self)',
  };
  if (
    response.status !== 200 ||
    response.redirected ||
    digest(bytes) !== manifest.sha256 ||
    [...response.headers.keys()].some((name) => !Object.hasOwn(headers, name)) ||
    Object.entries(headers).some(([name, value]) => response.headers.get(name) !== value)
  )
    throw new Error('Worker response check failed');
}

class BusyPort extends Error {}

export async function portConflict(diagnostics) {
  let text = '';
  for await (const part of diagnostics) {
    if (text.length < 8192) text += part.toString().slice(0, 8192 - text.length);
  }
  return /address (?:already )?in use|eaddrinuse|os error (?:48|98|10048)\b/i.test(text);
}

export async function runLocalRuntime(dir) {
  const executable = workerd.default;
  const child = spawn(executable, ['serve', 'local.capnp', '--control-fd=3'], {
    cwd: dir,
    stdio: ['ignore', 'ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH },
  });
  const busy = portConflict(child.stderr).catch(() => false);
  const finished = once(child, 'close');
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await finished;
  };
  let timeout;
  try {
    await Promise.race([
      once(child.stdio[3], 'data'),
      finished.then(async () => {
        if (await busy) throw new BusyPort('Worker port is already in use');
        throw new Error('Worker failed to start');
      }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Worker timed out')), 5000);
      }),
    ]);
    return { close, finished };
  } catch (err) {
    await close();
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function start(port = 0, pickPort = localPort) {
  const release = await approvedRelease();
  for (let attempt = 1; ; attempt++) {
    try {
      return await launch(port || (await pickPort()), release);
    } catch (error) {
      if (port || !(error instanceof BusyPort) || attempt >= 3) throw error;
    }
  }
}

async function launch(port, { html, worker, manifest }) {
  const dir = await mkdtemp(join(tmpdir(), 'setup-regtest-'));
  const address = '127.0.0.1';
  const url = 'http://' + address + ':' + port + '/';
  let runtime;
  let closing;
  const close = () =>
    (closing ??= (async () => {
      try {
        await runtime?.close();
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    })());
  try {
    await writeFile(join(dir, 'delivery.mjs'), worker);
    await writeFile(join(dir, 'index.html'), html);
    await writeFile(join(dir, 'local.capnp'), configuration(port, manifest.sha256));
    runtime = await runLocalRuntime(dir);
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    checkResponse(response, await response.bytes(), manifest);
    return { address: () => ({ address, port }), url, close, finished: runtime.finished };
  } catch (err) {
    await close();
    throw err;
  }
}
if (import.meta.main) {
  const server = await start(process.argv.includes('--ephemeral') ? 0 : 4180);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void server.close());
  console.log(server.url);
  await server.finished;
  await server.close();
}
