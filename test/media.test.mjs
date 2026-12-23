import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

Object.assign(process.env, {
  RENDER_EXTERNAL_URL: 'https://example.onrender.com',
  AWS_ENDPOINT_URL_S3: 'https://storage.example.org',
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
  S3_BUCKET: 'test-images',
  DATABASE_URL: 'postgres://localhost/test',
});
const { mediaRoutes } = await import('../dist/routes/media.js');
const { pool } = await import('../dist/db/index.js');
const { createPresignedUploadUrl, newMediaKey } = await import('../dist/services/objectStorage.js');

test('direct PUT has the correct extension and no empty file checksum', async () => {
  for (const [type, ext] of [
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
  ]) {
    const key = newMediaKey('owner', 'avatar', type);
    assert.ok(key.endsWith('.' + ext));
    const { uploadUrl } = await createPresignedUploadUrl(key, type);
    assert.doesNotMatch(uploadUrl, /x-amz-checksum/i);
  }
});

test('browser upload stores the avatar before updating its owner and rejects replay', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(cors, { origin: true });
  await app.register(jwt, { secret: 'test-only-media-secret' });
  app.decorate('authenticate', async (req) => {
    await req.jwtVerify();
  });
  await app.register(mediaRoutes);
  const owner = '00000000-0000-4000-8000-000000000001';
  const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: owner }) };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  );
  const writes = [];
  const store = t.mock.method(S3Client.prototype, 'send', async (cmd) => {
    assert.ok(cmd instanceof PutObjectCommand);
    assert.deepEqual(cmd.input.Body, png);
    assert.equal(cmd.input.ContentType, 'image/png');
    writes.push(cmd.input.Key);
    return {};
  });
  const sql = t.mock.method(pool, 'query', async ({ text }, params) => {
    assert.match(text, /update "user_profiles" set "avatar_object_key"/);
    assert.match(text, /where "user_profiles"."user_id" = \$3/);
    assert.equal(params[0], writes.at(-1));
    assert.equal(params[2], owner);
    return { rows: [[owner]] };
  });
  const sign = {
    method: 'POST',
    url: '/media/presign-upload',
    payload: { kind: 'avatar', contentType: 'image/png' },
  };
  assert.equal((await app.inject(sign)).statusCode, 401);
  const grant = async (kind = 'avatar') => {
    const res = await app.inject({ ...sign, headers, payload: { ...sign.payload, kind } });
    assert.equal(res.statusCode, 200, res.body);
    const { uploadUrl, objectKey } = res.json();
    assert.equal(new URL(uploadUrl).origin, process.env.RENDER_EXTERNAL_URL);
    assert.ok(objectKey.startsWith(`users/${owner}/${kind}/`));
    return { url: new URL(uploadUrl).pathname, objectKey };
  };
  const { url, objectKey } = await grant();
  const preflight = await app.inject({
    url,
    method: 'OPTIONS',
    headers: {
      origin: 'https://app.example.org',
      'access-control-request-method': 'PUT',
      'access-control-request-headers': 'content-type',
    },
  });
  assert.equal(preflight.statusCode, 204);
  assert.match(preflight.headers['access-control-allow-methods'], /PUT/);
  const put = (url, payload = png) =>
    app.inject({ method: 'PUT', url, headers: { 'content-type': 'image/png' }, payload });
  const ok = await put(url);
  assert.equal(ok.statusCode, 200, ok.body);
  assert.match(ok.headers['content-type'], /^application\/json/);
  assert.deepEqual(ok.json(), { success: true, objectKey });
  assert.deepEqual(writes, [objectKey]);
  assert.equal((await put(url)).statusCode, 403);
  assert.equal((await put((await grant()).url, Buffer.from('invalid'))).statusCode, 415);
  const view = (key) =>
    app.inject({ url: '/media/presign-view', query: { objectKey: key }, headers });
  assert.equal((await view(objectKey)).statusCode, 200);
  assert.equal((await view('users/other/avatar/a.png')).statusCode, 403);
  const face = await grant('facebank');
  const faceResult = await put(face.url);
  assert.equal(faceResult.statusCode, 200);
  assert.deepEqual(faceResult.json(), { success: true, objectKey: face.objectKey });
  assert.deepEqual(writes, [objectKey, face.objectKey]);
  store.mock.mockImplementation(async () => {
    throw new Error('unavailable');
  });
  assert.equal((await put((await grant()).url)).statusCode, 502);
  assert.equal(sql.mock.callCount(), 1);
});
