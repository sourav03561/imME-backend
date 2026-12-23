import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import { authRoutes } from '../dist/routes/auth.js';
import { pool } from '../dist/db/index.js';

const hash = (token) => createHash('sha256').update(token).digest('hex');

test('refresh rotates a valid session once without requiring a valid access JWT', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(jwt, { secret: 'test-only-signing-key' });
  app.decorate('authenticate', async (req) => {
    await req.jwtVerify();
  });
  await app.register(authRoutes);
  const refreshToken = randomBytes(40).toString('hex');
  let storedHash = hash(refreshToken);
  const client = {
    release() {},
    async query({ text }, params) {
      if (/^(begin|commit|rollback)/i.test(text)) return { rows: [] };
      if (text.startsWith('update')) {
        assert.match(text, /"token_hash" = \$2/);
        assert.match(text, /"revoked_at" is null/);
        assert.match(text, /"expires_at" > now\(\)/);
        assert.match(params[0], /^[a-f0-9]{64}$/);
        if (params[1] !== storedHash) return { rows: [] };
        storedHash = params[0];
        return { rows: [['owner']] };
      }
      assert.match(text, /from "users"/);
      assert.deepEqual(params, ['owner']);
      return { rows: [['owner', 'owner@example.invalid', null]] };
    },
  };
  t.mock.method(pool, 'connect', async () => client);
  const refresh = (payload) =>
    app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload,
      headers: { authorization: 'Bearer expired' },
    });
  assert.equal((await refresh({})).statusCode, 400);
  assert.equal((await refresh({ refreshToken: 'wrong' })).statusCode, 400);
  assert.equal((await refresh({ refreshToken: '0'.repeat(80) })).statusCode, 401);
  const first = await refresh({ refreshToken });
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.headers['cache-control'], 'no-store');
  const session = first.json();
  const claims = app.jwt.verify(session.accessToken);
  assert.equal(claims.sub, 'owner');
  assert.equal(claims.exp - claims.iat, 900);
  assert.equal(session.emailVerified, false);
  assert.notEqual(session.refreshToken, refreshToken);
  assert.equal(hash(session.refreshToken), storedHash);
  assert.equal((await refresh({ refreshToken })).statusCode, 401);
  const next = await refresh({ refreshToken: session.refreshToken });
  assert.equal(next.statusCode, 200);
  assert.notEqual(next.json().accessToken, session.accessToken);
});
