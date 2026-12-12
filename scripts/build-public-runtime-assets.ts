import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
const runtimeRequire = createRequire(import.meta.url);
const { FONT_RUNTIME, FONT_RUNTIME_PATH } = runtimeRequire('../workers/r2-gateway/google-fonts.ts') as typeof import('../workers/r2-gateway/google-fonts');
const { SMART_FAVICON_RUNTIME, SMART_FAVICON_PATH } = runtimeRequire('../workers/r2-gateway/smart-favicon.ts') as typeof import('../workers/r2-gateway/smart-favicon');

const output = new URL('../workers/public-runtime/.assets/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('../workers/r2-gateway/runtime-assets.json', import.meta.url), 'utf8')) as Record<string, { path: string; sha256: string }>;
const execute = promisify(execFile);
await mkdir(output, { recursive: true });
const allowed = new Set([...Object.values(manifest).map(entry => entry.path.slice(1)), FONT_RUNTIME_PATH.slice(1), SMART_FAVICON_PATH.slice(1), '_headers']);
const validateDirectory = async (directory: URL, prefix = ''): Promise<void> => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) await validateDirectory(new URL(entry.name + '/', directory), path + '/');
    else if (!entry.isFile() || !allowed.has(path)) throw new Error('Unapproved file in public runtime build: ' + path);
  }
};
await validateDirectory(output);
for (const entry of Object.values(manifest)) {
  if (!/^\/runtime\/[A-Za-z0-9._-]+$/.test(entry.path) || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Invalid public runtime manifest entry');
  const target = new URL('.' + entry.path, output);
  const matches = (body: Uint8Array) => createHash('sha256').update(body).digest('hex') === entry.sha256;
  let body: Buffer | undefined;
  try { const cached = await readFile(target); if (matches(cached)) body = cached; } catch { /* First build. */ }
  if (!body) {
    const result = await execute('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '30', '-A', 'Mozilla/5.0', 'https://assets.gemigo.app' + entry.path], { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 });
    body = result.stdout;
    if (!matches(body)) throw new Error('Public runtime digest mismatch: ' + entry.path);
  }
  await mkdir(new URL('./', target), { recursive: true });
  await writeFile(target, body);
}
for (const [path, body] of [[FONT_RUNTIME_PATH, FONT_RUNTIME], [SMART_FAVICON_PATH, SMART_FAVICON_RUNTIME]]) {
  const target = new URL('.' + path, output);
  await mkdir(new URL('./', target), { recursive: true });
  await writeFile(target, body);
}
const headers = [...Object.values(manifest).map(entry => entry.path), FONT_RUNTIME_PATH, SMART_FAVICON_PATH]
  .map(path => `${path}\n  X-Content-Type-Options: nosniff\n  X-Gemigo-Runtime: static-assets\n  Access-Control-Allow-Origin: *\n  Cache-Control: ${path === SMART_FAVICON_PATH ? 'no-cache' : 'public, max-age=31536000, immutable'}\n`).join('');
await writeFile(new URL('_headers', output), headers);
if (process.argv.includes('--copy-to-docs')) {
  const docs = new URL('../developer-docs/dist/', import.meta.url);
  await readFile(new URL('index.html', docs)); // Require the existing curated docs build first.
  for (const path of allowed) {
    if (path === '_headers') continue;
    const target = new URL(path, docs);
    await mkdir(new URL('./', target), { recursive: true });
    await writeFile(target, await readFile(new URL(path, output)));
  }
  const marker = '# Public platform runtimes';
  const previous = await readFile(new URL('_headers', docs), 'utf8');
  await writeFile(new URL('_headers', docs), previous.split(marker)[0] + '\n' + marker + '\n' + headers);
}
console.log(JSON.stringify({ output: fileURLToPath(output), publicAssets: 4, vendorDigests: 'verified' }));
