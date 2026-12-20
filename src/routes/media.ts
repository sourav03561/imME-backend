import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createPresignedUploadUrl, createPresignedViewUrl } from '../services/b2Storage.js';

export async function mediaRoutes(app: FastifyInstance): Promise<void> {
  app.post('/media/presign-upload', { preHandler: [app.authenticate] }, async (req, reply) => {
    const body = z
      .object({
        kind: z.enum(['avatar', 'facebank']),
        contentType: z.enum(['image/webp', 'image/jpeg', 'image/png']).default('image/webp'),
      })
      .safeParse(req.body);

    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
    return createPresignedUploadUrl(req.user.sub, body.data.kind, body.data.contentType);
  });

  app.get('/media/presign-view', { preHandler: [app.authenticate] }, async (req, reply) => {
    const query = z.object({ objectKey: z.string().min(1) }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: query.error.flatten() });

    const expectedPrefix = `users/${req.user.sub}/`;
    if (!query.data.objectKey.startsWith(expectedPrefix)) {
      return reply.code(403).send({ error: 'Forbidden media object key.' });
    }

    const url = await createPresignedViewUrl(query.data.objectKey);
    return { url };
  });
}
