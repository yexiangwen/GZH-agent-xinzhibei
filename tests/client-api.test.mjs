import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../src/api.js';

test('cloud site password challenge is distinct from app login failure', async () => {
 const previous = globalThis.fetch;
 globalThis.fetch = async () => new Response('site password required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="restricted"' } });
 try {
  await assert.rejects(() => api('/bootstrap'), error => error.code === 'cloud_auth_required');
 } finally { globalThis.fetch = previous; }
});
