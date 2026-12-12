import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';

const require = createRequire(realpathSync(new URL('../workers/r2-gateway/node_modules/wrangler/package.json', import.meta.url)));
const { Miniflare } = require('miniflare');
const { build } = require('esbuild');
const built = await build({ entryPoints: ['workers/r2-gateway/worker.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
const mf = new Miniflare({ modules: true, script: built.outputFiles[0].text, compatibilityDate: '2026-09-18', r2Buckets: ['ASSETS'], bindings: { APPS_ROOT_DOMAIN: 'gemigo.app', ANALYTICS_ENABLED: 'true' } });
try {
  const bucket = await mf.getR2Bucket('ASSETS');
  const source = '<html><head><title>Large app</title><script src="https://cdn.tailwindcss.com"></script><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto"></head><body><script>const fixture="' + 'x'.repeat(3 * 1024 * 1024) + '";</script></body></html>';
  await bucket.put('apps/large/current/index.html', source, { httpMetadata: { contentType: 'text/html' } });
  let response = await mf.dispatchFetch('https://large.gemigo.app/');
  const transformed = await response.text();
  assert.equal(response.headers.get('x-gemigo-document-cache'), 'MISS');
  assert.ok(transformed.includes('https://assets.gemigo.app/runtime/tailwind'));
  assert.ok(transformed.includes('https://fonts.googleapis.com/css2?family=Roboto'), 'existing oversized-font policy stays unchanged');
  assert.ok(transformed.includes('data-gemigo-favicon-runtime'));
  assert.ok(transformed.includes('data-gemigo-analytics'));
  const etag = response.headers.get('etag');
  // A cache put consumes the same streamed transformation; wait for that write.
  for (let attempt = 0; attempt < 20; attempt++) {
    response = await mf.dispatchFetch('https://large.gemigo.app/api/user/ismustmobile');
    assert.equal(await response.text(), transformed);
    if (response.headers.get('x-gemigo-document-cache') === 'HIT') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(response.headers.get('x-gemigo-document-cache'), 'HIT');
  for (const path of ['/Public/Mobile/ecshe_css/wapmain.css', '/different/deep/route', '/?q=ignored']) {
    response = await mf.dispatchFetch('https://large.gemigo.app' + path);
    assert.equal(response.headers.get('x-gemigo-document-cache'), 'HIT');
    assert.equal(await response.text(), transformed);
  }
  assert.equal(await (await bucket.get('apps/large/current/index.html')).text(), source);
  response = await mf.dispatchFetch('https://large.gemigo.app/', { headers: { 'if-none-match': etag } });
  assert.equal(response.status, 304);
  assert.equal(await response.text(), '');
  response = await mf.dispatchFetch('https://large.gemigo.app/', { method: 'HEAD' });
  assert.equal(await response.text(), '');
  response = await mf.dispatchFetch('https://large.gemigo.app/', { headers: { 'cache-control': 'no-store' } });
  assert.equal(response.headers.get('x-gemigo-document-cache'), 'BYPASS');
  assert.equal(await response.text(), transformed);
  console.log(JSON.stringify({ passed: true, sourceBytes: Buffer.byteLength(source), sameBytesAcrossFallbackPaths: true, runtimeFaviconAnalyticsPreserved: true, fontSizePolicyPreserved: true, originalObjectUnchanged: true, validatorsAndBypassPreserved: true }));
} finally {
  await mf.dispose();
}
