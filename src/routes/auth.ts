import crypto from 'node:crypto';
import argon2 from 'argon2';
import { eq, and, isNull } from 'drizzle-orm';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { EMOTION_KEYS, EMOTION_META, loginSchema, registerSchema } from '@imme/shared';
import { db } from '../db/index.js';
import {
  disabilityProfiles,
  emailOtps,
  faceBankEntries,
  genderProfiles,
  refreshTokens,
  userProfiles,
  users,
} from '../db/schema.js';
import { sendVerificationOtpEmail } from '../services/emailService.js';
import { purgeUserMedia } from '../services/b2Storage.js';

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (existing) {
      return reply.code(409).send({ error: 'Account already exists.' });
    }

    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });
    const [created] = await db.insert(users).values({ email, passwordHash }).returning();

    await Promise.all([
      db.insert(userProfiles).values({
        userId: created.id,
        language: parsed.data.language ?? 'english',
        theme: parsed.data.theme ?? 'emerald',
      }),
      db.insert(genderProfiles).values({
        userId: created.id,
        sliderPosition: 50,
        confirmedIdentity: null,
        encryptedSelfDescription: '',
        confirmed: false,
      }),
      db.insert(disabilityProfiles).values({
        userId: created.id,
        skipped: false,
      }),
      db.insert(faceBankEntries).values(
        EMOTION_KEYS.map((emo) => ({
          userId: created.id,
          emotion: emo,
          faceType: 'emoji',
          faceValue: EMOTION_META[emo].emojis[1] ?? EMOTION_META[emo].emojis[0],
          objectKey: null,
          initialRating: null,
          confirmed: false,
        }))
      ),
    ]);

    const otp = generateOtp();
    await db.insert(emailOtps).values({
      userId: created.id,
      purpose: 'verify_email',
      codeHash: hashToken(otp),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    await sendVerificationOtpEmail(email, otp, 'verify_email');
    return reply.code(201).send({ userId: created.id, verificationSent: true });
  });

  app.post('/auth/verify-email', async (req, reply) => {
    const body = z.object({ email: z.string().email(), otp: z.string().length(6) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    const user = await db.query.users.findFirst({ where: eq(users.email, body.data.email.toLowerCase()) });
    if (!user) return reply.code(404).send({ error: 'User not found.' });

    const record = await db.query.emailOtps.findFirst({
      where: and(
        eq(emailOtps.userId, user.id),
        eq(emailOtps.purpose, 'verify_email'),
        eq(emailOtps.codeHash, hashToken(body.data.otp)),
        isNull(emailOtps.consumedAt)
      ),
    });

    if (!record || record.expiresAt < new Date()) {
      return reply.code(400).send({ error: 'Invalid or expired verification code.' });
    }

    await db.update(emailOtps).set({ consumedAt: new Date() }).where(eq(emailOtps.id, record.id));
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));

    return { verified: true };
  });

  app.post('/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const user = await db.query.users.findFirst({ where: eq(users.email, parsed.data.email.toLowerCase()) });
    if (!user || !user.passwordHash) {
      return reply.code(401).send({ error: 'Invalid credentials.' });
    }

    const valid = await argon2.verify(user.passwordHash, parsed.data.password);
    if (!valid) return reply.code(401).send({ error: 'Invalid credentials.' });

    const accessToken = app.jwt.sign({ sub: user.id, email: user.email }, { expiresIn: '15m' });
    const rawRefresh = crypto.randomBytes(40).toString('hex');
    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: hashToken(rawRefresh),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    return { accessToken, refreshToken: rawRefresh, emailVerified: Boolean(user.emailVerifiedAt) };
  });

  app.delete('/account', { preHandler: [app.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    await purgeUserMedia(userId);
    await db.delete(users).where(eq(users.id, userId));
    return reply.send({ deleted: true });
  });
}
