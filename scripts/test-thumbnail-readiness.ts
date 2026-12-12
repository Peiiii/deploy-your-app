import assert from 'node:assert/strict';
import readinessModule from '../frontend/src/utils/thumbnail-readiness.ts';
const { createThumbnailReadinessChecker } = readinessModule as typeof import('../frontend/src/utils/thumbnail-readiness');

let saved: string | null = null;
const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
let now = 0, requests = 0, status = 200;
const request: typeof fetch = async (_url, init) => {
  requests++;
  assert.equal(init?.method, 'HEAD');
  assert.equal(init?.cache, 'no-store', 'placeholder GET responses must not be mistaken for ready HEAD responses');
  return new Response(null, { status });
};
const checker = () => createThumbnailReadinessChecker({ fetch: request, now: () => now, storage: () => storage });
const check = checker();
const urls = Array.from({ length: 50 }, (_, i) => `https://assets.gemigo.app/thumbnails/app-${i}.webp?v=1`);
await Promise.all(urls.flatMap(url => Array.from({ length: 5 }, () => check(url))));
assert.equal(requests, 50, 'five simultaneous uses of each thumbnail share one HEAD request');
for (let navigation = 0; navigation < 10; navigation++) {
  const reloaded = checker();
  await Promise.all(urls.map(url => reloaded(url)));
}
assert.equal(requests, 50, 'ten full reloads reuse session readiness instead of making 500 more HEAD requests');
await check(urls[0].replace('v=1', 'v=2'));
assert.equal(requests, 51, 'a changed thumbnail version is checked independently');
now = 24 * 60 * 60 * 1000;
await check(urls[0]);
assert.equal(requests, 52, 'readiness expires with the one-day image cache');
status = 202;
await check('pending'); await check('pending');
assert.equal(requests, 54, 'pending placeholders remain eligible for real readiness polling');
status = 200;
await check('pending'); await check('pending');
assert.equal(requests, 55);
const failing = createThumbnailReadinessChecker({ fetch: async () => { throw Error('offline'); }, storage: () => undefined });
await assert.rejects(failing('failed'), /offline/); await assert.rejects(failing('failed'), /offline/);
const restricted = createThumbnailReadinessChecker({ fetch: request, storage: () => { throw Error('restricted'); } });
await restricted('restricted'); await restricted('restricted');
assert.equal(requests, 56, 'restricted storage still uses the in-memory success');
const corrupt = createThumbnailReadinessChecker({ fetch: request, storage: () => ({ getItem: () => '{broken', setItem: () => {} }) });
await corrupt('corrupt');
console.log(JSON.stringify({ passed: true, galleryUrls: 50, simultaneousUses: 250, reloads: 10, repeatedReadyRequests: 0 }));
