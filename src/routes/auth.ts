import crypto from 'node:crypto';
import argon2 from 'argon2';
import { z } from 'zod';
import { eq, and, desc, gt, isNull, sql } from 'drizzle-orm';
import { FastifyInstance } from 'fastify';
import {
  EMOTION_KEYS,
  EMOTION_META,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyResetOtpSchema,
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
import { purgeUserMedia } from '../services/objectStorage.js';

const OTP_TTL_MS = 15 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

type OtpPurpose = 'verify_email' | 'reset_password';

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

async function issueOtp(
  executor: DbExecutor,
  userId: string,
  purpose: OtpPurpose
): Promise<string> {
  const now = new Date();
  await executor
    .update(emailOtps)
    .set({ consumedAt: now })
    .where(
      and(
        eq(emailOtps.userId, userId),
        eq(emailOtps.purpose, purpose),
        isNull(emailOtps.consumedAt)
      )
    );

  const otp = generateOtp();
  await executor.insert(emailOtps).values({
    userId,
    purpose,
    codeHash: hashToken(otp),
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
  });
  return otp;
}

async function verifyActiveOtp(
  userId: string,
  purpose: OtpPurpose,
  rawOtp: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const label = purpose === 'verify_email' ? 'verification' : 'reset';
  const record = await db.query.emailOtps.findFirst({
    where: and(
      eq(emailOtps.userId, userId),
      eq(emailOtps.purpose, purpose),
      isNull(emailOtps.consumedAt)
    ),
    orderBy: [desc(emailOtps.createdAt)],
  });

  if (!record) {
    return { ok: false, error: `No active ${label} code found. Please request a new code.` };
  }

  if (record.expiresAt <= new Date()) {
    return { ok: false, error: `Your ${label} code has expired. Please request a new code.` };
  }

  if (!hashesMatch(record.codeHash, hashToken(rawOtp))) {
    return { ok: false, error: `Invalid ${label} code.` };
  }

  return { ok: true };
}

async function isWithinOtpCooldown(userId: string, purpose: OtpPurpose): Promise<boolean> {
  const latestOtp = await db.query.emailOtps.findFirst({
    where: and(eq(emailOtps.userId, userId), eq(emailOtps.purpose, purpose)),
    orderBy: [desc(emailOtps.createdAt)],
  });

  return Boolean(
    latestOtp && Date.now() - latestOtp.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS
  );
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

      const generatedOtp = await issueOtp(tx, user.id, 'verify_email');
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

      const check = await verifyActiveOtp(user.id, 'verify_email', body.data.otp);
      if (!check.ok) {
        return reply.code(400).send({ error: check.error });
      }

      const now = new Date();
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

      if (await isWithinOtpCooldown(user.id, 'verify_email')) {
        return reply
          .code(429)
          .send({ error: 'Please wait a minute before requesting a new verification code.' });
      }

      const otp = await db.transaction((tx) => issueOtp(tx, user.id, 'verify_email'));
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

  app.post(
    '/auth/forgot-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (req, reply) => {
      const body = forgotPasswordSchema.safeParse(req.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'Please provide a valid email address.' });
      }

      const email = body.data.email.trim().toLowerCase();
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });

      // Avoid leaking whether an email is registered
      if (!user) {
        return { sent: true, expiresInMinutes: 15 };
      }

      if (await isWithinOtpCooldown(user.id, 'reset_password')) {
        return reply
          .code(429)
          .send({ error: 'Please wait a minute before requesting a new reset code.' });
      }

      const otp = await db.transaction((tx) => issueOtp(tx, user.id, 'reset_password'));
      const emailResult = await sendVerificationOtpEmail(email, otp, 'reset_password');

      if (!emailResult.sent && !emailResult.stubbed) {
        return reply
          .code(502)
          .send({ error: emailResult.error ?? 'Failed to send password reset email.' });
      }

      return { sent: true, expiresInMinutes: 15 };
    }
  );

  app.post(
    '/auth/verify-reset-otp',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '5 minutes',
        },
      },
    },
    async (req, reply) => {
      const body = verifyResetOtpSchema.safeParse(req.body);
      if (!body.success) {
        const flattened = body.error.flatten();
        const message =
          flattened.fieldErrors.otp?.[0] ??
          flattened.fieldErrors.email?.[0] ??
          'Please enter a valid email and 6-digit reset code.';
        return reply.code(400).send({ error: message });
      }

      const email = body.data.email.trim().toLowerCase();
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (!user) {
        return reply.code(400).send({ error: 'Invalid or expired reset code.' });
      }

      const check = await verifyActiveOtp(user.id, 'reset_password', body.data.otp);
      if (!check.ok) {
        return reply.code(400).send({ error: check.error });
      }

      return { valid: true };
    }
  );

  app.post(
    '/auth/reset-password',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '5 minutes',
        },
      },
    },
    async (req, reply) => {
      const body = resetPasswordSchema.safeParse(req.body);
      if (!body.success) {
        const flattened = body.error.flatten();
        const message =
          flattened.fieldErrors.newPassword?.[0] ??
          flattened.fieldErrors.otp?.[0] ??
          flattened.fieldErrors.email?.[0] ??
          'Please provide a valid email, 6-digit reset code, and new password.';
        return reply.code(400).send({ error: message });
      }

      const email = body.data.email.trim().toLowerCase();
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (!user) {
        return reply.code(400).send({ error: 'Invalid or expired reset code.' });
      }

      const check = await verifyActiveOtp(user.id, 'reset_password', body.data.otp);
      if (!check.ok) {
        return reply.code(400).send({ error: check.error });
      }

      const passwordHash = await argon2.hash(body.data.newPassword, { type: argon2.argon2id });
      const now = new Date();

      await db.transaction(async (tx) => {
        await tx
          .update(emailOtps)
          .set({ consumedAt: now })
          .where(
            and(
              eq(emailOtps.userId, user.id),
              eq(emailOtps.purpose, 'reset_password'),
              isNull(emailOtps.consumedAt)
            )
          );

        await tx
          .update(users)
          .set({
            passwordHash,
            emailVerifiedAt: user.emailVerifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));

        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt)));
      });

      return { reset: true };
    }
  );

  const issueSession = (
    user: Pick<typeof users.$inferSelect, 'id' | 'email' | 'emailVerifiedAt'>,
    refreshToken: string
  ) => ({
    accessToken: app.jwt.sign(
      { sub: user.id, email: user.email },
      { expiresIn: '15m', jti: crypto.randomUUID() }
    ),
    refreshToken,
    emailVerified: Boolean(user.emailVerifiedAt),
  });

  const refreshSchema = z.object({ refreshToken: z.string().regex(/^[a-f0-9]{80}$/) });

  app.post('/auth/refresh', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid refresh token format.' });

    const session = await db.transaction(async (tx) => {
      // Rotate in one conditional update. Concurrent uses cannot both succeed.
      // Preserve the initial 30-day deadline and password-reset revocation.
      const next = crypto.randomBytes(40).toString('hex');
      const [token] = await tx.update(refreshTokens)
        .set({ tokenHash: hashToken(next) })
        .where(and(
          eq(refreshTokens.tokenHash, hashToken(parsed.data.refreshToken)),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, sql`now()`)
        ))
        .returning({ userId: refreshTokens.userId });
      if (!token) return null;

      const [user] = await tx.select({
        id: users.id, email: users.email, emailVerifiedAt: users.emailVerifiedAt,
      }).from(users).where(eq(users.id, token.userId));
      if (!user) throw new Error('Missing refresh session owner');
      return issueSession(user, next);
    });

    if (!session) return reply.code(401).send({ error: 'Invalid or expired refresh token.' });
    return session;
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

    reply.header('Cache-Control', 'no-store');
    const rawRefresh = crypto.randomBytes(40).toString('hex');
    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: hashToken(rawRefresh),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    return issueSession(user, rawRefresh);
  });

  app.delete('/account', { preHandler: [app.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    await purgeUserMedia(userId);
    await db.delete(users).where(eq(users.id, userId));
    return reply.send({ deleted: true });
  });
}
