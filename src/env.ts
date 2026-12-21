import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  PORT: z.coerce.number().default(3001),
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  JWT_SECRET: z.string().min(16).default('dev-only-change-before-production-secret'),
  ENCRYPTION_SECRET: z.string().min(16).optional(),
  DATABASE_URL: z.string().min(1).default('postgres://postgres:postgres@localhost:5432/imme'),
  DIRECT_DATABASE_URL: z.string().optional(),
  // S3-compatible object storage (Neon Storage or Backblaze B2)
  AWS_ENDPOINT_URL_S3: z.string().url().optional(),
  AWS_REGION: z.string().default('us-east-2'),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET: z.string().default('imme-media'),
  B2_ENDPOINT: z.string().url().optional(),
  B2_REGION: z.string().default('us-west-004'),
  B2_BUCKET: z.string().default('imme-private-media'),
  B2_KEY_ID: z.string().optional(),
  B2_APP_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default('imME <onboarding@resend.dev>'),
});

export const env = envSchema.parse(process.env);
