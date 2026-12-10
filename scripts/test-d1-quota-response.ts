import assert from 'node:assert/strict';
import { handleError } from '../workers/api/src/utils/error-handler';
for (const kind of ['read', 'write']) {
  const response = handleError(
    new Error(
      `D1_ERROR: Your account has exceeded D1's free tier daily row ${kind} limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.`
    )
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const body = (await response.json()) as { code: string; retryAt: string; stack?: string };
  assert.equal(body.code, 'DATABASE_QUOTA_EXCEEDED');
  assert.equal(body.stack, undefined);
  const reset = new Date(body.retryAt);
  assert.equal(reset.getUTCHours(), 0);
  assert.ok(reset.getTime() > Date.now());
  assert.ok(Number(response.headers.get('Retry-After')) > 0);
}
console.log(
  'D1 quota responses: 503, reset time, retry header, no stack and no cached failure passed'
);
