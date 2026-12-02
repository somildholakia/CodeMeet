import assert from 'node:assert/strict';
import test from 'node:test';
import { safeReturnTo } from './returnTo.js';

test('accepts direct meeting invites and supported dashboard paths', () => {
  assert.equal(safeReturnTo('/meeting/pair-123?source=team#code'), '/meeting/pair-123?source=team#code');
  assert.equal(safeReturnTo('/dashboard/meetings'), '/dashboard/meetings');
});
test('discards stale, malformed, or unrelated destinations', () => {
  for (const value of [undefined, '', '/login', 'https://elsewhere.test/meeting/id', '//elsewhere.test/meeting/id',
    '/\\elsewhere.test/meeting/id', '/dashboard/../meeting/id', '/meeting/a%2Fb', '/meeting/?x=1', '/meeting/foo\n']) {
    assert.equal(safeReturnTo(value), null);
  }
});
