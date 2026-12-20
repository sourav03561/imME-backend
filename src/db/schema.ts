import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// 1. Core Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 320 }).notNull().unique(),
  passwordHash: text('password_hash'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. OAuth Identities (Apple / Google links)
export const oauthIdentities = pgTable(
  'oauth_identities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 32 }).notNull(), // 'apple' | 'google'
    providerUserId: text('provider_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('oauth_provider_user_uidx').on(t.provider, t.providerUserId)]
);

// 3. Refresh Tokens (hashed)
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('refresh_tokens_user_idx').on(t.userId)]
);

// 4. Email OTPs (hashed, 15m TTL)
export const emailOtps = pgTable(
  'email_otps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: varchar('purpose', { length: 32 }).notNull(), // 'verify_email' | 'reset_password'
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('email_otps_user_purpose_idx').on(t.userId, t.purpose)]
);

// 5. User Profiles (name, phone, DOB, language, theme, avatar_object_key)
export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  firstName: varchar('first_name', { length: 100 }).default('').notNull(),
  lastName: varchar('last_name', { length: 100 }).default('').notNull(),
  phone: varchar('phone', { length: 40 }).default('').notNull(),
  countryCode: varchar('country_code', { length: 12 }).default('+1').notNull(),
  dateOfBirth: varchar('date_of_birth', { length: 20 }).default('').notNull(),
  language: varchar('language', { length: 16 }).default('english').notNull(),
  theme: varchar('theme', { length: 16 }).default('emerald').notNull(),
  avatarObjectKey: text('avatar_object_key'),
  profileCompletedAt: timestamp('profile_completed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 6. Gender Profiles (slider 0-100, confirmed identity, encrypted self-description)
export const genderProfiles = pgTable('gender_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  sliderPosition: smallint('slider_position'), // 0..100
  confirmedIdentity: varchar('confirmed_identity', { length: 48 }),
  encryptedSelfDescription: text('encrypted_self_description').default('').notNull(),
  confirmed: boolean('confirmed').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 7. Disability Profiles (Mind/Body/Brain status, conditions, encrypted descriptions, skipped flag)
export const disabilityProfiles = pgTable('disability_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  mindStatus: varchar('mind_status', { length: 24 }),
  mindConditions: jsonb('mind_conditions').$type<string[]>().default([]).notNull(),
  mindOtherText: text('mind_other_text').default('').notNull(),
  encryptedMindDescription: text('encrypted_mind_description').default('').notNull(),
  bodyStatus: varchar('body_status', { length: 24 }),
  bodyConditions: jsonb('body_conditions').$type<string[]>().default([]).notNull(),
  bodyOtherText: text('body_other_text').default('').notNull(),
  encryptedBodyDescription: text('encrypted_body_description').default('').notNull(),
  brainStatus: varchar('brain_status', { length: 24 }),
  brainConditions: jsonb('brain_conditions').$type<string[]>().default([]).notNull(),
  brainOtherText: text('brain_other_text').default('').notNull(),
  encryptedBrainDescription: text('encrypted_brain_description').default('').notNull(),
  skipped: boolean('skipped').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 8. Face Bank Entries (happy/sad/scared/angry, type, emoji/preset or object_key, initial rating 0-9)
export const faceBankEntries = pgTable(
  'face_bank_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    emotion: varchar('emotion', { length: 16 }).notNull(), // 'happy' | 'sad' | 'scared' | 'angry'
    faceType: varchar('face_type', { length: 16 }).notNull(), // 'emoji' | 'illustrated' | 'photo'
    faceValue: text('face_value').notNull(), // emoji char or illustrated preset id
    objectKey: text('object_key'), // S3 object_key when faceType = 'photo'
    initialRating: smallint('initial_rating'), // 0..9 nullable
    confirmed: boolean('confirmed').default(false).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('face_bank_user_emotion_uidx').on(t.userId, t.emotion)]
);

// 9. Activities (status, name, description, clarification, zone, start/end timestamps, duration, sleep, env, CMS/GEAR, i & m, notes, soft delete)
export const activities = pgTable(
  'activities',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 16 }).notNull(), // 'saved' | 'draft'
    name: varchar('name', { length: 160 }),
    description: text('description').notNull(),
    clarification: jsonb('clarification'),
    developmentalZone: smallint('developmental_zone').notNull(),
    aiSuggestedZone: smallint('ai_suggested_zone'),
    aiExplanation: text('ai_explanation'),
    date: varchar('date', { length: 10 }).notNull(),
    startTime: varchar('start_time', { length: 5 }).notNull(),
    endTime: varchar('end_time', { length: 5 }).notNull(),
    followingDay: boolean('following_day').default(false).notNull(),
    endDate: varchar('end_date', { length: 10 }).notNull(),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').default(0).notNull(),
    isSleep: boolean('is_sleep').default(false).notNull(),
    peopleMode: varchar('people_mode', { length: 16 }),
    environment: jsonb('environment').notNull(),
    cms1: jsonb('cms1').notNull(),
    cms2: jsonb('cms2').notNull(),
    cms3: varchar('cms3', { length: 16 }),
    cms4: jsonb('cms4').notNull(),
    cms5: jsonb('cms5').notNull(),
    cms6: jsonb('cms6').notNull(),
    cms6Spectrum: smallint('cms6_spectrum'),
    weighingI: smallint('weighing_i'),
    weighingM: smallint('weighing_m'),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('activities_user_start_idx').on(t.userId, t.startAt, t.isSleep),
    index('activities_user_date_idx').on(t.userId, t.date, t.isSleep),
  ]
);

// 10. Activity People (name/identifier, relationship, notes)
export const activityPeople = pgTable(
  'activity_people',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    activityId: varchar('activity_id', { length: 64 })
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    nameOrIdentifier: varchar('name_or_identifier', { length: 120 }).notNull(),
    relationship: varchar('relationship', { length: 32 }).notNull(),
    notes: text('notes').default('').notNull(),
  },
  (t) => [index('activity_people_activity_idx').on(t.activityId)]
);
