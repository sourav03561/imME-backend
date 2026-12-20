import { z } from 'zod';
import { isLockedZone } from './sleepRules.js';
import { DZId } from './types.js';

export const languageSchema = z.enum(['english', 'french', 'spanish']);
export const themeSchema = z.enum(['emerald', 'midnight', 'obsidian', 'ocean', 'daylight', 'sand']);

export const dzIdSchema = z
  .union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
    z.literal(8),
  ])
  .refine((zId) => !isLockedZone(zId as DZId), {
    message: 'Developmental Zones 5, 6, and 7 are currently locked (definitions pending).',
  });

export const genderIdentitySchema = z.enum([
  'male-man',
  'transgender-man',
  'masculine-nonbinary',
  'nonbinary',
  'bigender',
  'genderfluid',
  'feminine-nonbinary',
  'transgender-woman',
  'female-woman',
  'agender',
  'another-identity',
  'no-preference',
  'prefer-not-to-say',
]);

export const genderProfileSchema = z.object({
  sliderPosition: z.number().int().min(0).max(100).nullable(),
  confirmedIdentity: genderIdentitySchema.nullable(),
  selfDescription: z.string().max(300),
  confirmed: z.boolean(),
});

const disabilityCategorySchema = z.object({
  status: z.enum(['yes', 'no', 'prefer-not']).nullable(),
  conditions: z.array(z.string().max(120)),
  otherText: z.string().max(300),
  personalDescription: z.string().max(1000),
});

export const disabilityProfileSchema = z.object({
  mind: disabilityCategorySchema,
  body: disabilityCategorySchema,
  brain: disabilityCategorySchema,
  skipped: z.boolean(),
});

export const faceBankEntrySchema = z.object({
  emotion: z.enum(['happy', 'sad', 'scared', 'angry']),
  faceType: z.enum(['emoji', 'illustrated', 'photo']),
  faceValue: z.string().max(500),
  initialRating: z.number().int().min(0).max(9).nullable(),
  confirmed: z.boolean(),
});

export const userProfileSchema = z.object({
  id: z.string().min(1),
  isDemo: z.boolean().default(false),
  email: z.string().email(),
  firstName: z.string().max(100),
  lastName: z.string().max(100),
  phone: z.string().max(40),
  countryCode: z.string().max(12),
  dateOfBirth: z.string().max(20),
  photoObjectKey: z.string().max(500).nullable(),
  photoDataUrl: z.string().nullable().optional(),
  language: languageSchema.nullable().optional(),
  theme: themeSchema.nullable().optional(),
  gender: genderProfileSchema,
  disability: disabilityProfileSchema,
  faceBank: z.object({
    happy: faceBankEntrySchema,
    sad: faceBankEntrySchema,
    scared: faceBankEntrySchema,
    angry: faceBankEntrySchema,
  }),
  profileCompletedAt: z.string().nullable(),
});

export const personEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  relationship: z.enum([
    'Family',
    'Friend',
    'Partner',
    'Colleague',
    'Acquaintance',
    'Stranger',
    'Other',
  ]),
  notes: z.string().max(500),
});

export const weighingScaleSchema = z.object({
  i: z.number().int().min(0).max(9).nullable(),
  m: z.number().int().min(0).max(9).nullable(),
});

export const activityRecordSchema = z
  .object({
    id: z.string().min(1),
    status: z.enum(['saved', 'draft']),
    name: z.string().max(160).optional(),
    description: z.string().max(2000),
    clarification: z
      .object({
        question: z.string().max(300),
        role: z.string().max(160),
        additionalContext: z.string().max(500),
      })
      .optional(),
    developmentalZone: dzIdSchema,
    aiSuggestedZone: dzIdSchema.optional(),
    aiExplanation: z.string().max(1000).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    followingDay: z.boolean(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    durationMinutes: z.number().int().min(0).max(1440 * 7),
    isSleep: z.boolean(),
    peopleMode: z.enum(['alone', 'with-others']).nullable(),
    people: z.array(personEntrySchema),
    environment: z.object({
      placeName: z.string().max(200),
      type: z.enum(['Indoor', 'Outdoor', 'Virtual', 'Mixed']).nullable(),
      surroundings: z.string().max(500),
    }),
    cms1: z.array(z.enum(['Brain', 'Mind', 'Body'])),
    cms2: z.object({
      childlike: z.number().int().min(0).max(100),
      teenlike: z.number().int().min(0).max(100),
      adultlike: z.number().int().min(0).max(100),
      touched: z.boolean(),
    }),
    cms3: z.enum(['Play', 'Work', 'Rest', 'Sleep']).nullable(),
    cms4: z.object({
      selected: z.array(z.enum(['Sound', 'Scent', 'Sight', 'Taste', 'Touch'])),
      unanswered: z.boolean(),
    }),
    cms5: z.object({
      happy: z.number().int().min(0).max(9).nullable(),
      sad: z.number().int().min(0).max(9).nullable(),
      scared: z.number().int().min(0).max(9).nullable(),
      angry: z.number().int().min(0).max(9).nullable(),
    }),
    cms6: z.array(z.enum(['mindLESS', 'MINDfull'])),
    cms6Spectrum: z.number().int().min(0).max(100).nullable().optional(),
    contributions: weighingScaleSchema.optional(),
    notes: z.string().max(2000),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .superRefine((act, ctx) => {
    const isSleep = act.isSleep || act.cms3 === 'Sleep';
    if (isSleep && act.developmentalZone !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['developmentalZone'],
        message: 'Sleeping activities must remain in Developmental Zone 1.',
      });
    }
    if (!isSleep && act.status === 'saved' && act.cms2.touched) {
      const sum = act.cms2.childlike + act.cms2.teenlike + act.cms2.adultlike;
      if (sum !== 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cms2'],
          message: 'Childlike, Teenlike, and Adultlike percentages must add up to 100%.',
        });
      }
    }
    if (!isSleep && act.status === 'saved') {
      if (act.contributions?.i == null || act.contributions?.m == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['contributions'],
          message: 'Both i and m ratings (0-9) are required before saving a waking activity.',
        });
      }
    }
  });

export const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  language: languageSchema.optional(),
  theme: themeSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const verifyEmailSchema = z.object({
  email: z.string().trim().email(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Please enter all 6 digits of your verification code.'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const verifyResetOtpSchema = z.object({
  email: z.string().trim().email(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Please enter all 6 digits of your reset code.'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Please enter all 6 digits of your reset code.'),
  newPassword: z.string().min(8).max(128),
});

export const syncActivitiesSchema = z.object({
  activities: z.array(activityRecordSchema).max(200),
  deletedIds: z.array(z.string().min(1)).max(200).default([]),
});
