import crypto from 'node:crypto';
import argon2 from 'argon2';
import { eq, and, desc, isNull } from 'drizzle-orm';
import { FastifyInstance } from 'fastify';
import {
  EMOTION_KEYS,
  EMOTION_META,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '@imme/shared';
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

const OTP_TTL_MS = 15 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function hashesMatch(expectedHex: string, actualHex: string): boolean {
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length === 0 || expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

type DbExecutor = Pick<typeof db, 'update' | 'insert'>;

async function issueVerificationOtp(executor: DbExecutor, userId: string): Promise<string> {
  const now = new Date();
  await executor
    .update(emailOtps)
    .set({ consumedAt: now })
    .where(
      and(
        eq(emailOtps.userId, userId),
        eq(emailOtps.purpose, 'verify_email'),
        isNull(emailOtps.consumedAt)
      )
    );

  const otp = generateOtp();
  await executor.insert(emailOtps).values({
    userId,
    purpose: 'verify_email',
    codeHash: hashToken(otp),
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
  });
  return otp;
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (existing) {
      return reply.code(409).send({ error: 'Account already exists.' });
    }

    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });

    const { created, otp } = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email, passwordHash }).returning();

      await Promise.all([
        tx.insert(userProfiles).values({
          userId: user.id,
          language: parsed.data.language ?? 'english',
          theme: parsed.data.theme ?? 'emerald',
        }),
        tx.insert(genderProfiles).values({
          userId: user.id,
          sliderPosition: 50,
          confirmedIdentity: null,
          encryptedSelfDescription: '',
          confirmed: false,
        }),
        tx.insert(disabilityProfiles).values({
          userId: user.id,
          skipped: false,
        }),
        tx.insert(faceBankEntries).values(
          EMOTION_KEYS.map((emo) => ({
            userId: user.id,
            emotion: emo,
            faceType: 'emoji',
            faceValue: EMOTION_META[emo].emojis[1] ?? EMOTION_META[emo].emojis[0],
            objectKey: null,
            initialRating: null,
            confirmed: false,
          }))
        ),
      ]);

      const generatedOtp = await issueVerificationOtp(tx, user.id);
      return { created: user, otp: generatedOtp };
    });

    const emailResult = await sendVerificationOtpEmail(email, otp, 'verify_email');
    return reply.code(201).send({ userId: created.id, verificationSent: emailResult.sent });
  });

  app.post(
    '/auth/verify-email',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '5 minutes',
        },
      },
    },
    async (req, reply) => {
      const body = verifyEmailSchema.safeParse(req.body);
      if (!body.success) {
        const flattened = body.error.flatten();
        const message =
          flattened.fieldErrors.otp?.[0] ??
          flattened.fieldErrors.email?.[0] ??
          'Please enter a valid email and 6-digit verification code.';
        return reply.code(400).send({ error: message });
      }

      const email = body.data.email.trim().toLowerCase();
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (!user) return reply.code(404).send({ error: 'User not found.' });

      const record = await db.query.emailOtps.findFirst({
        where: and(
          eq(emailOtps.userId, user.id),
          eq(emailOtps.purpose, 'verify_email'),
          isNull(emailOtps.consumedAt)
        ),
        orderBy: [desc(emailOtps.createdAt)],
      });

      if (!record) {
        return reply
          .code(400)
          .send({ error: 'No active verification code found. Please request a new code.' });
      }

      const now = new Date();
      if (record.expiresAt <= now) {
        return reply
          .code(400)
          .send({ error: 'Verification code has expired. Please request a new code.' });
      }

      if (!hashesMatch(record.codeHash, hashToken(body.data.otp))) {
        return reply.code(400).send({ error: 'Invalid verification code.' });
      }

      await db.transaction(async (tx) => {
        await tx
          .update(emailOtps)
          .set({ consumedAt: now })
          .where(
            and(
              eq(emailOtps.userId, user.id),
              eq(emailOtps.purpose, 'verify_email'),
              isNull(emailOtps.consumedAt)
            )
          );
        await tx
          .update(users)
          .set({
            emailVerifiedAt: user.emailVerifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));
      });

      return { verified: true };
    }
  );

  app.post(
    '/auth/resend-verification',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (req, reply) => {
      const body = resendVerificationSchema.safeParse(req.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'Please provide a valid email address.' });
      }

      const email = body.data.email.trim().toLowerCase();
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (!user) return reply.code(404).send({ error: 'User not found.' });

      if (user.emailVerifiedAt) {
        return { sent: false, alreadyVerified: true };
      }

      const latestOtp = await db.query.emailOtps.findFirst({
        where: and(eq(emailOtps.userId, user.id), eq(emailOtps.purpose, 'verify_email')),
        orderBy: [desc(emailOtps.createdAt)],
      });

      if (
        latestOtp &&
        Date.now() - latestOtp.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS
      ) {
        return reply
          .code(429)
          .send({ error: 'Please wait a minute before requesting a new verification code.' });
      }

      const otp = await db.transaction((tx) => issueVerificationOtp(tx, user.id));
      const emailResult = await sendVerificationOtpEmail(email, otp, 'verify_email');

      if (!emailResult.sent && !emailResult.stubbed) {
        return reply
          .code(502)
          .send({ error: emailResult.error ?? 'Failed to send verification email.' });
      }

      return { sent: emailResult.sent, expiresInMinutes: 15 };
    }
  );

  app.get('/auth/verification-status', { preHandler: [app.authenticate] }, async (req, reply) => {
    const user = await db.query.users.findFirst({ where: eq(users.id, req.user.sub) });
    if (!user) return reply.code(404).send({ error: 'User not found.' });

    return {
      userId: user.id,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
    };
  });

  app.post('/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const user = await db.query.users.findFirst({
      where: eq(users.email, parsed.data.email.trim().toLowerCase()),
    });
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
