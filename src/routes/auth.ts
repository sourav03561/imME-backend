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
import { env } from '../env.js';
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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function otpDigest(userId: string, purpose: OtpPurpose, otp: string) {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`otp:${userId}:${purpose}:${otp}`)
    .digest('hex');
}

async function lockAccount(tx: Tx, userId: string) {
  const [account] = await tx
    .select({ verified: users.emailVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  return account;
}

function latestAttempt(tx: Tx, userId: string, purpose: OtpPurpose) {
  return tx.query.emailOtps.findFirst({
    where: and(eq(emailOtps.userId, userId), eq(emailOtps.purpose, purpose)),
    orderBy: [desc(emailOtps.createdAt)],
  });
}

// Reserve the cooldown under a row lock. Keep the replacement inactive until
// Resend accepts it, without holding a database connection during the HTTP call.
async function deliverOtp(
  app: FastifyInstance,
  userId: string,
  email: string,
  purpose: OtpPurpose
) {
  const attempt = await db.transaction(async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account || (purpose === 'verify_email' && account.verified))
      return { status: 'unavailable' } as const;
    const latest = await latestAttempt(tx, userId, purpose);
    const now = new Date();
    const wait = (latest?.createdAt.getTime() ?? 0) + OTP_RESEND_COOLDOWN_MS - now.getTime();
    if (wait > 0) return { status: 'cooldown', seconds: Math.ceil(wait / 1000) } as const;
    const otp = String(crypto.randomInt(100000, 1000000));
    const [row] = await tx
      .insert(emailOtps)
      .values({
        userId,
        purpose,
        codeHash: 'v2:' + otpDigest(userId, purpose, otp),
        createdAt: now,
        consumedAt: now,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      })
      .returning({ id: emailOtps.id });
    return { status: 'reserved', id: row.id, otp } as const;
  });
  if (attempt.status !== 'reserved') return attempt;
  const result = await sendVerificationOtpEmail(email, attempt.otp, purpose);
  if (!result.sent) {
    app.log.warn({ purpose, reason: result.reason }, 'OTP delivery failed');
    return { status: 'failed' } as const;
  }
  return db.transaction(async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account || (purpose === 'verify_email' && account.verified))
      return { status: 'unavailable' } as const;
    const latest = await latestAttempt(tx, userId, purpose);
    if (latest?.id !== attempt.id || latest.expiresAt <= new Date())
      return { status: 'failed' } as const;
    await tx
      .update(emailOtps)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(emailOtps.userId, userId),
          eq(emailOtps.purpose, purpose),
          isNull(emailOtps.consumedAt)
        )
      );
    await tx.update(emailOtps).set({ consumedAt: null }).where(eq(emailOtps.id, attempt.id));
    return { status: 'sent' } as const;
  });
}

async function consumeOtp(tx: Tx, userId: string, id: string) {
  if (!(await lockAccount(tx, userId))) return false;
  const rows = await tx
    .update(emailOtps)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(emailOtps.id, id),
        eq(emailOtps.userId, userId),
        isNull(emailOtps.consumedAt),
        gt(emailOtps.expiresAt, sql`clock_timestamp()`)
      )
    )
    .returning({ id: emailOtps.id });
  return rows.length === 1;
}

async function verifyActiveOtp(
  userId: string,
  purpose: OtpPurpose,
  rawOtp: string
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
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

  // Honor unexpired pre-deployment codes for the rest of their 15-minute lifetime.
  const valid = record.codeHash.startsWith('v2:')
    ? hashesMatch(record.codeHash.slice(3), otpDigest(userId, purpose, rawOtp))
    : hashesMatch(record.codeHash, hashToken(rawOtp));
  if (!valid) {
    return { ok: false, error: `Invalid ${label} code.` };
  }

  return { ok: true, id: record.id };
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
      return reply
        .code(409)
        .send({
          error: 'Account already exists.',
          ...(!existing.emailVerifiedAt ? { canResendVerification: true } : {}),
        });
    }

    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });

    const created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash })
        .onConflictDoNothing({ target: users.email })
        .returning();
      if (!user) return null;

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

      return user;
    });
    if (!created) return reply.code(409).send({ error: 'Account already exists.' });
    // Account creation has committed. A delivery failure must not prompt a second signup.
    const result = await deliverOtp(app, created.id, email, 'verify_email').catch(() => {
      app.log.error({ purpose: 'verify_email' }, 'OTP persistence failed');
      return { status: 'failed' } as const;
    });
    const verificationSent = result.status === 'sent';
    return reply
      .code(201)
      .send({
        userId: created.id,
        verificationSent,
        ...(!verificationSent
          ? {
              message:
                'Account created. Verification email could not be sent. Request a new code after one minute.',
              canResendVerification: true,
              retryAfterSeconds: 60,
            }
          : {}),
      });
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
      const consumed = await db.transaction(async (tx) => {
        if (!(await consumeOtp(tx, user.id, check.id))) return false;
        await tx
          .update(users)
          .set({
            emailVerifiedAt: user.emailVerifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));
        return true;
      });
      if (!consumed) return reply.code(400).send({ error: 'Code expired or already used.' });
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

      const result = await deliverOtp(app, user.id, email, 'verify_email');
      if (result.status === 'cooldown') {
        return reply.header('Retry-After', result.seconds).code(429).send({
          error: 'Please wait before requesting a new code.',
          retryAfterSeconds: result.seconds,
        });
      }
      if (result.status === 'unavailable') return { sent: false, alreadyVerified: true };
      if (result.status !== 'sent') {
        return reply
          .code(502)
          .send({
            error: 'Unable to send the email. Please try again in one minute.',
            retryAfterSeconds: 60,
          });
      }
      return { sent: true, expiresInMinutes: 15 };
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

      const result = await deliverOtp(app, user.id, email, 'reset_password');
      if (result.status === 'cooldown') {
        return reply.header('Retry-After', result.seconds).code(429).send({
          error: 'Please wait before requesting a new code.',
          retryAfterSeconds: result.seconds,
        });
      }
      if (result.status === 'unavailable') return { sent: true, expiresInMinutes: 15 };
      if (result.status !== 'sent') {
        return reply
          .code(502)
          .send({
            error: 'Unable to send the email. Please try again in one minute.',
            retryAfterSeconds: 60,
          });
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

      const consumed = await db.transaction(async (tx) => {
        if (!(await consumeOtp(tx, user.id, check.id))) return false;
        await tx
          .update(users)
          .set({
            passwordHash,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));

        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt)));
        return true;
      });
      if (!consumed) return reply.code(400).send({ error: 'Code expired or already used.' });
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

  app.post(
    '/auth/refresh',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store');
      const parsed = refreshSchema.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid refresh token format.' });

      const session = await db.transaction(async (tx) => {
        // Rotate in one conditional update. Concurrent uses cannot both succeed.
        // Preserve the initial 30-day deadline and password-reset revocation.
        const next = crypto.randomBytes(40).toString('hex');
        const [token] = await tx
          .update(refreshTokens)
          .set({ tokenHash: hashToken(next) })
          .where(
            and(
              eq(refreshTokens.tokenHash, hashToken(parsed.data.refreshToken)),
              isNull(refreshTokens.revokedAt),
              gt(refreshTokens.expiresAt, sql`now()`)
            )
          )
          .returning({ userId: refreshTokens.userId });
        if (!token) return null;

        const [user] = await tx
          .select({
            id: users.id,
            email: users.email,
            emailVerifiedAt: users.emailVerifiedAt,
          })
          .from(users)
          .where(eq(users.id, token.userId));
        if (!user) throw new Error('Missing refresh session owner');
        return issueSession(user, next);
      });

      if (!session) return reply.code(401).send({ error: 'Invalid or expired refresh token.' });
      return session;
    }
  );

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
