import { eq } from 'drizzle-orm';
import { FastifyInstance } from 'fastify';
import { EMOTION_KEYS, EmotionKey, FaceBankEntry, userProfileSchema } from '@imme/shared';
import { db } from '../db/index.js';
import {
  disabilityProfiles,
  faceBankEntries,
  genderProfiles,
  userProfiles,
  users,
} from '../db/schema.js';
import { decryptSensitiveText, encryptSensitiveText } from '../services/cryptoService.js';

export async function profileRoutes(app: FastifyInstance): Promise<void> {
  app.get('/profile', { preHandler: [app.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    const [user, profile, gender, disability, faces] = await Promise.all([
      db.query.users.findFirst({ where: eq(users.id, userId) }),
      db.query.userProfiles.findFirst({ where: eq(userProfiles.userId, userId) }),
      db.query.genderProfiles.findFirst({ where: eq(genderProfiles.userId, userId) }),
      db.query.disabilityProfiles.findFirst({ where: eq(disabilityProfiles.userId, userId) }),
      db.query.faceBankEntries.findMany({ where: eq(faceBankEntries.userId, userId) }),
    ]);

    if (!user || !profile) {
      return reply.code(404).send({ error: 'Profile not found.' });
    }

    const faceBankMap = {} as Record<EmotionKey, FaceBankEntry>;
    for (const emo of EMOTION_KEYS) {
      const row = faces.find((f) => f.emotion === emo);
      faceBankMap[emo] = row
        ? {
            emotion: emo,
            faceType: row.faceType as FaceBankEntry['faceType'],
            faceValue: row.faceType === 'photo' && row.objectKey ? row.objectKey : row.faceValue,
            initialRating: row.initialRating ?? null,
            confirmed: row.confirmed,
          }
        : {
            emotion: emo,
            faceType: 'emoji',
            faceValue: '😊',
            initialRating: null,
            confirmed: false,
          };
    }

    return {
      id: user.id,
      isDemo: false,
      email: user.email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      phone: profile.phone,
      countryCode: profile.countryCode,
      dateOfBirth: profile.dateOfBirth,
      photoObjectKey: profile.avatarObjectKey,
      language: profile.language,
      theme: profile.theme,
      gender: gender
        ? {
            sliderPosition: gender.sliderPosition,
            confirmedIdentity: gender.confirmedIdentity,
            selfDescription: decryptSensitiveText(gender.encryptedSelfDescription),
            confirmed: gender.confirmed,
          }
        : { sliderPosition: 50, confirmedIdentity: null, selfDescription: '', confirmed: false },
      disability: disability
        ? {
            mind: {
              status: disability.mindStatus,
              conditions: disability.mindConditions,
              otherText: disability.mindOtherText,
              personalDescription: decryptSensitiveText(disability.encryptedMindDescription),
            },
            body: {
              status: disability.bodyStatus,
              conditions: disability.bodyConditions,
              otherText: disability.bodyOtherText,
              personalDescription: decryptSensitiveText(disability.encryptedBodyDescription),
            },
            brain: {
              status: disability.brainStatus,
              conditions: disability.brainConditions,
              otherText: disability.brainOtherText,
              personalDescription: decryptSensitiveText(disability.encryptedBrainDescription),
            },
            skipped: disability.skipped,
          }
        : {
            mind: { status: null, conditions: [], otherText: '', personalDescription: '' },
            body: { status: null, conditions: [], otherText: '', personalDescription: '' },
            brain: { status: null, conditions: [], otherText: '', personalDescription: '' },
            skipped: false,
          },
      faceBank: faceBankMap,
      profileCompletedAt: profile.profileCompletedAt?.toISOString() ?? null,
    };
  });

  app.put('/profile', { preHandler: [app.authenticate] }, async (req, reply) => {
    const parsed = userProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const userId = req.user.sub;
    const p = parsed.data;
    const now = new Date();

    await Promise.all([
      db
        .update(userProfiles)
        .set({
          firstName: p.firstName,
          lastName: p.lastName,
          phone: p.phone,
          countryCode: p.countryCode,
          dateOfBirth: p.dateOfBirth,
          avatarObjectKey: p.photoObjectKey,
          language: p.language ?? 'english',
          theme: p.theme ?? 'emerald',
          profileCompletedAt: p.profileCompletedAt ? new Date(p.profileCompletedAt) : null,
          updatedAt: now,
        })
        .where(eq(userProfiles.userId, userId)),

      db
        .insert(genderProfiles)
        .values({
          userId,
          sliderPosition: p.gender.sliderPosition,
          confirmedIdentity: p.gender.confirmedIdentity,
          encryptedSelfDescription: encryptSensitiveText(p.gender.selfDescription),
          confirmed: p.gender.confirmed,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: genderProfiles.userId,
          set: {
            sliderPosition: p.gender.sliderPosition,
            confirmedIdentity: p.gender.confirmedIdentity,
            encryptedSelfDescription: encryptSensitiveText(p.gender.selfDescription),
            confirmed: p.gender.confirmed,
            updatedAt: now,
          },
        }),

      db
        .insert(disabilityProfiles)
        .values({
          userId,
          mindStatus: p.disability.mind.status,
          mindConditions: p.disability.mind.conditions,
          mindOtherText: p.disability.mind.otherText,
          encryptedMindDescription: encryptSensitiveText(p.disability.mind.personalDescription),
          bodyStatus: p.disability.body.status,
          bodyConditions: p.disability.body.conditions,
          bodyOtherText: p.disability.body.otherText,
          encryptedBodyDescription: encryptSensitiveText(p.disability.body.personalDescription),
          brainStatus: p.disability.brain.status,
          brainConditions: p.disability.brain.conditions,
          brainOtherText: p.disability.brain.otherText,
          encryptedBrainDescription: encryptSensitiveText(p.disability.brain.personalDescription),
          skipped: p.disability.skipped,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: disabilityProfiles.userId,
          set: {
            mindStatus: p.disability.mind.status,
            mindConditions: p.disability.mind.conditions,
            mindOtherText: p.disability.mind.otherText,
            encryptedMindDescription: encryptSensitiveText(p.disability.mind.personalDescription),
            bodyStatus: p.disability.body.status,
            bodyConditions: p.disability.body.conditions,
            bodyOtherText: p.disability.body.otherText,
            encryptedBodyDescription: encryptSensitiveText(p.disability.body.personalDescription),
            brainStatus: p.disability.brain.status,
            brainConditions: p.disability.brain.conditions,
            brainOtherText: p.disability.brain.otherText,
            encryptedBrainDescription: encryptSensitiveText(p.disability.brain.personalDescription),
            skipped: p.disability.skipped,
            updatedAt: now,
          },
        }),
    ]);

    for (const emo of EMOTION_KEYS) {
      const entry = p.faceBank[emo];
      await db
        .insert(faceBankEntries)
        .values({
          userId,
          emotion: emo,
          faceType: entry.faceType,
          faceValue: entry.faceType === 'photo' ? '' : entry.faceValue,
          objectKey: entry.faceType === 'photo' ? entry.faceValue : null,
          initialRating: entry.initialRating,
          confirmed: entry.confirmed,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [faceBankEntries.userId, faceBankEntries.emotion],
          set: {
            faceType: entry.faceType,
            faceValue: entry.faceType === 'photo' ? '' : entry.faceValue,
            objectKey: entry.faceType === 'photo' ? entry.faceValue : null,
            initialRating: entry.initialRating,
            confirmed: entry.confirmed,
            updatedAt: now,
          },
        });
    }

    return { saved: true };
  });
}
