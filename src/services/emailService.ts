import crypto from 'node:crypto';
import { Resend } from 'resend';
import { env } from '../env.js';

const apiKey = env.RESEND_API_KEY?.trim();
const resend = apiKey ? new Resend(apiKey) : null;

type Failure =
  'missing_key' | 'test_sender' | 'unverified_domain' | 'credentials' | 'rate_limit' | 'provider';
type SendOtpEmailResult = { sent: true } | { sent: false; reason: Failure };

function failureReason(message: string): Failure {
  if (/only send testing emails/i.test(message)) return 'test_sender';
  if (/domain.*not verified/i.test(message)) return 'unverified_domain';
  if (/api key|permission/i.test(message)) return 'credentials';
  if (/rate limit|too many requests|quota/i.test(message)) return 'rate_limit';
  return 'provider';
}

export async function sendVerificationOtpEmail(
  to: string,
  otpCode: string,
  purpose: 'verify_email' | 'reset_password'
): Promise<SendOtpEmailResult> {
  const subject =
    purpose === 'verify_email' ? 'Verify your imME account' : 'Reset your imME password';

  const heading = purpose === 'verify_email' ? 'Verify your email address' : 'Reset your password';

  const bodyText =
    purpose === 'verify_email'
      ? `Your imME verification code is: ${otpCode}. It expires in 15 minutes.`
      : `Your imME password reset code is: ${otpCode}. It expires in 15 minutes.`;

  const htmlPrompt =
    purpose === 'verify_email'
      ? 'Enter this 6-digit verification code in imME:'
      : 'Enter this 6-digit password reset code in imME:';

  const bodyHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111827;">
      <h2 style="margin: 0 0 12px; font-size: 20px;">${heading}</h2>
      <p style="margin: 0 0 16px; font-size: 14px; color: #4b5563;">
        ${htmlPrompt}
      </p>
      <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; padding: 16px; text-align: center; background: #f3f4f6; border-radius: 12px; color: #111827;">
        ${otpCode}
      </div>
      <p style="margin: 16px 0 0; font-size: 12px; color: #6b7280;">
        This code expires in 15 minutes. If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  if (!resend) return { sent: false, reason: 'missing_key' };
  try {
    const options = { signal: AbortSignal.timeout(10000), idempotencyKey: crypto.randomUUID() };
    const { data, error } = await resend.emails.send(
      {
        from: env.RESEND_FROM_EMAIL.trim(),
        to,
        subject,
        text: bodyText,
        html: bodyHtml,
      },
      options
    );
    if (error || !data?.id) return { sent: false, reason: failureReason(error?.message ?? '') };
    return { sent: true };
  } catch {
    return { sent: false, reason: 'provider' };
  }
}
