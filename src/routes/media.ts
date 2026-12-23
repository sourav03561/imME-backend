import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { userProfiles } from '../db/schema.js';
import { env } from '../env.js';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createPresignedUploadUrl,
  createPresignedViewUrl,
  newMediaKey,
  storageConfigured,
  storeImage,
} from '../services/objectStorage.js';

const uploadSchema = z.object({
  kind: z.enum(['avatar', 'facebank']),
  contentType: z.enum(['image/webp', 'image/jpeg', 'image/png']).default('image/webp'),
});

type Upload = z.infer<typeof uploadSchema> & { userId: string; objectKey: string; expires: number };

function matchesImage(body: Buffer, type: Upload['contentType']) {
  switch (type) {
    case 'image/jpeg':
      return body.subarray(0, 3).toString('hex') === 'ffd8ff';
    case 'image/png':
      return body.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    case 'image/webp':
      return body.toString('ascii', 0, 4) === 'RIFF' && body.toString('ascii', 8, 12) === 'WEBP';
  }
}

export async function mediaRoutes(app: FastifyInstance): Promise<void> {
  // The existing client PUTs a blob to uploadUrl without a bearer header.
  // On single-instance Render use one-use grants to avoid bucket CORS requirements.
  const pending = new Map<string, Upload>();
  app.post('/media/presign-upload', { preHandler: [app.authenticate] }, async (req, reply) => {
    const body = uploadSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
    if (!storageConfigured())
      return reply.code(503).send({ error: 'Photo storage is not configured.' });
    const { kind, contentType } = body.data;
    const userId = req.user.sub;
    const objectKey = newMediaKey(userId, kind, contentType);
    reply.header('Cache-Control', 'no-store');
    if (!env.RENDER_EXTERNAL_URL) return createPresignedUploadUrl(objectKey, contentType);

    const token = randomBytes(32).toString('hex');
    pending.set(token, { userId, objectKey, kind, contentType, expires: Date.now() + 60_000 });
    setTimeout(() => pending.delete(token), 60_000).unref();
    const uploadUrl = new URL(`/media/upload/${token}`, env.RENDER_EXTERNAL_URL).href;
    return { uploadUrl, objectKey };
  });

  app.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp'],
    { parseAs: 'buffer' },
    (_req, body, done) => done(null, body)
  );

  app.put<{ Params: { token: string }; Body: Buffer }>(
    '/media/upload/:token',
    {
      bodyLimit: 10 * 1024 * 1024,
      logLevel: 'silent',
      onRequest: async (req, reply) => {
        const upload = pending.get(req.params.token);
        if (!upload || upload.expires <= Date.now()) {
          return reply
            .code(403)
            .send({ error: 'Upload link expired or invalid. Select the photo again.' });
        }
      },
    },
    async (req, reply) => {
      const upload = pending.get(req.params.token);
      if (!upload || upload.expires <= Date.now())
        return reply.code(403).send({ error: 'Invalid upload.' });
      pending.delete(req.params.token);
      const { userId, contentType, objectKey, kind } = upload;
      if (
        req.headers['content-type']?.split(';')[0] !== contentType ||
        !Buffer.isBuffer(req.body) ||
        !matchesImage(req.body, contentType)
      ) {
        return reply
          .code(415)
          .send({ error: 'Select a JPEG, PNG or WebP image matching the requested type.' });
      }
      try {
        await storeImage(objectKey, contentType, req.body);
      } catch (error) {
        app.log.error(
          { name: error instanceof Error ? error.name : 'Unknown' },
          'Image storage failed'
        );
        return reply.code(502).send({ error: 'Photo upload failed. Please retry.' });
      }
      if (kind === 'avatar') {
        const [profile] = await db
          .update(userProfiles)
          .set({ avatarObjectKey: objectKey, updatedAt: new Date() })
          .where(eq(userProfiles.userId, userId))
          .returning({ userId: userProfiles.userId });
        if (!profile) return reply.code(404).send({ error: 'Profile not found.' });
      }
      return reply.code(200).send({ success: true, objectKey });
    }
  );

  app.get('/media/presign-view', { preHandler: [app.authenticate] }, async (req, reply) => {
    const query = z.object({ objectKey: z.string().min(1) }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: query.error.flatten() });

    reply.header('Cache-Control', 'no-store');
    const expectedPrefix = `users/${req.user.sub}/`;
    if (!query.data.objectKey.startsWith(expectedPrefix)) {
      return reply.code(403).send({ error: 'Forbidden media object key.' });
    }

    const url = await createPresignedViewUrl(query.data.objectKey);
    return { url };
  });
}
