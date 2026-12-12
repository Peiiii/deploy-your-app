import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, URL } from 'node:url';

const runtimeRequire = createRequire(import.meta.url);
const { FONT_RUNTIME, FONT_RUNTIME_PATH } = runtimeRequire('../workers/r2-gateway/google-fonts.ts') as typeof import('../workers/r2-gateway/google-fonts');
const { SMART_FAVICON_RUNTIME, SMART_FAVICON_PATH } = runtimeRequire('../workers/r2-gateway/smart-favicon.ts') as typeof import('../workers/r2-gateway/smart-favicon');
const directory = new URL('../workers/public-runtime/.assets/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('../workers/r2-gateway/runtime-assets.json', import.meta.url), 'utf8')) as Record<string, { path: string; sha256: string }>;
const digest = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
const base = process.argv[2];
for (const entry of Object.values(manifest)) {
  const bytes = await readFile(new URL('.' + entry.path, directory));
  assert.equal(digest(bytes), entry.sha256);
}
for (const [path, body] of [[FONT_RUNTIME_PATH, FONT_RUNTIME], [SMART_FAVICON_PATH, SMART_FAVICON_RUNTIME]]) {
  assert.equal(await readFile(new URL('.' + path, directory), 'utf8'), body);
}
if (base) {
  for (const path of [...Object.values(manifest).map(entry => entry.path), FONT_RUNTIME_PATH, SMART_FAVICON_PATH]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    const actual = new Uint8Array(await response.arrayBuffer());
    assert.equal(digest(actual), digest(await readFile(new URL('.' + path, directory))), path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-gemigo-runtime'), 'static-assets');
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('content-type') ?? '', path.endsWith('.js') ? /javascript/ : /text\/plain/);
    const cache = response.headers.get('cache-control') ?? '';
    assert.match(cache, path === SMART_FAVICON_PATH ? /no-cache/ : /immutable/);
    const head = await fetch(base + path, { method: 'HEAD' });
    assert.equal(head.status, 200); assert.equal(await head.text(), '');
    const validator = response.headers.get('etag'); assert.ok(validator);
    const conditional = await fetch(base + path, { headers: { 'if-none-match': validator } });
    assert.equal(conditional.status, 304); assert.equal(await conditional.text(), '');
  }
  assert.equal((await fetch(base + '/runtime/unapproved-file.js')).status, 404);
  assert.equal((await fetch(base + '/.env')).status, 404);
}
const probe = new URL('.private-publish-probe-' + crypto.randomUUID(), directory);
await writeFile(probe, 'test-only, not a credential');
try {
  const execute = promisify(execFile);
  await assert.rejects(execute(process.execPath, [
    fileURLToPath(new URL('../server/node_modules/tsx/dist/cli.mjs', import.meta.url)),
    fileURLToPath(new URL('./build-public-runtime-assets.ts', import.meta.url)),
  ]), /Unapproved file in public runtime build/);
} finally { await unlink(probe); }
console.log(JSON.stringify({ passed: true, publicFiles: 4, exactSourceBytes: true, rejectsUnapprovedFiles: true, http: Boolean(base) }));
