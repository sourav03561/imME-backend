import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import { PGlite } from '@electric-sql/pglite';

test('registration and password reset share delivery but keep codes independent', async (t) => {
  process.env.RESEND_API_KEY = randomUUID();
  process.env.RESEND_FROM_EMAIL = 'auth@example.invalid';
  process.env.JWT_SECRET = randomUUID();
  process.env.DATABASE_URL = 'postgres://localhost:1/unused';
  const { authRoutes } = await import('../dist/routes/auth.js');
  const { pool } = await import('../dist/db/index.js');
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(
    await readFile(new URL('../drizzle/0000_omniscient_cyclops.sql', import.meta.url), 'utf8')
  );
  // Run Drizzle's actual SQL on a private PostgreSQL instance.
  const query = async ({ text, rowMode }, params) => pg.query(text, params, { rowMode });
  t.mock.method(pool, 'query', query);
  t.mock.method(pool, 'connect', async () => ({ query, release() {} }));
  const app = Fastify();
  t.after(() => app.close());
  const warnings = t.mock.method(app.log, 'warn', () => {});
  await app.register(jwt, { secret: process.env.JWT_SECRET });
  app.decorate('authenticate', async (req) => req.jwtVerify());
  await app.register(authRoutes);
  let fail = true;
  const email = 'signup@example.invalid';
  const password = randomUUID();
  const inbox = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const payload = JSON.parse(options.body);
    const otp = payload.text.match(/\b\d{6}\b/)?.[0];
    inbox.push({ otp, from: payload.from, to: payload.to, subject: payload.subject });
    if (fail)
      return Response.json(
        {
          name: 'validation_error',
          message: 'You can only send testing emails to ' + email + ' ' + otp,
        },
        { status: 403 }
      );
    return Response.json({ id: randomUUID() });
  });
  const post = async (route, expected, body = {}) => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/' + route,
      payload: { email, ...body },
    });
    assert.equal(res.statusCode, expected, route + ' returned ' + res.statusCode);
    return res.json();
  };
  const advance = () =>
    pg.exec("UPDATE email_otps SET created_at=created_at-interval '61 seconds'");
  const registration = await post('register', 201, { password });
  assert.equal(registration.verificationSent, false);
  assert.ok(registration.userId && registration.message);
  assert.equal(registration.canResendVerification, true);
  assert.equal((await post('register', 409, { password })).canResendVerification, true);
  assert.equal((await post('login', 200, { password })).emailVerified, false);
  assert.ok((await post('resend-verification', 429)).retryAfterSeconds > 0);
  await post('verify-email', 400, { otp: inbox[0].otp });
  await advance();
  fail = false;
  assert.equal((await post('resend-verification', 200)).sent, true);
  const verify = inbox.at(-1).otp;
  assert.match(verify, /^\d{6}$/);
  const [active] = (
    await pg.query(
      "select code_hash, expires_at-created_at=interval '15 minutes' as ttl from email_otps where consumed_at is null"
    )
  ).rows;
  assert.ok(active.ttl && /^v2:[a-f0-9]{64}$/.test(active.code_hash));
  await post('resend-verification', 429);
  await post('forgot-password', 200);
  const reset = inbox.at(-1).otp;
  await post('forgot-password', 429);
  if (reset !== verify) {
    await post('verify-email', 400, { otp: reset });
    await post('verify-reset-otp', 400, { otp: verify });
  }
  await advance();
  fail = true;
  for (const route of ['resend-verification', 'forgot-password']) {
    const error = await post(route, 502);
    assert.ok(!error.error.includes(email));
  }
  for (const call of warnings.mock.calls)
    assert.deepEqual(Object.keys(call.arguments[0]).sort(), ['purpose', 'reason']);
  assert.equal(warnings.mock.calls[0].arguments[0].reason, 'test_sender');
  await post('verify-reset-otp', 200, { otp: reset });
  const newPassword = randomUUID();
  await post('reset-password', 200, { otp: reset, newPassword });
  await post('reset-password', 400, { otp: reset, newPassword });
  await post('login', 401, { password });
  assert.equal((await post('login', 200, { password: newPassword })).emailVerified, false);
  await post('verify-email', 200, { otp: verify });
  await post('verify-email', 400, { otp: verify });
  assert.equal((await post('resend-verification', 200)).alreadyVerified, true);
  assert.equal((await post('login', 200, { password: newPassword })).emailVerified, true);
  fail = false;
  await advance();
  await post('forgot-password', 200);
  const old = inbox.at(-1).otp;
  await advance();
  await post('forgot-password', 200);
  const current = inbox.at(-1).otp;
  if (old !== current) await post('verify-reset-otp', 400, { otp: old });
  await pg.exec("update email_otps set expires_at=now()-interval '1 second'");
  await post('reset-password', 400, { otp: current, newPassword });
  await pg.exec('delete from users');
  assert.equal((await post('register', 201, { password })).verificationSent, true);
  const initial = inbox.at(-1).otp;
  await advance();
  await post('resend-verification', 200);
  const replacement = inbox.at(-1).otp;
  if (initial !== replacement) await post('verify-email', 400, { otp: initial });
  await post('verify-email', 200, { otp: replacement });
  assert.ok(inbox.every((m) => m.from === process.env.RESEND_FROM_EMAIL && m.to.includes(email)));
  assert.ok(inbox.some((m) => m.subject.includes('Reset')));
  assert.ok(inbox.some((m) => m.subject.includes('Verify')));
});
