import { Resend } from 'resend';
import { env } from '../env.js';

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export async function sendVerificationOtpEmail(
  to: string,
  otpCode: string,
  purpose: 'verify_email' | 'reset_password'
): Promise<void> {
  const subject =
    purpose === 'verify_email'
      ? 'Verify your imME account'
      : 'Reset your imME password';

  const bodyText =
    purpose === 'verify_email'
      ? `Your imME verification code is: ${otpCode}. It expires in 15 minutes.`
      : `Your imME password reset code is: ${otpCode}. It expires in 15 minutes.`;

  if (!resend) {
    console.info(`[Resend stub] To: ${to} | Subject: ${subject} | Code: ${otpCode}`);
    return;
  }

  await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to,
    subject,
    text: bodyText,
  });
}
