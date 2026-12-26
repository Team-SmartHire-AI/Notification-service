import { layout } from '../layouts/base.layout.js';
import { otpDataSchema } from '../../validators/email.validator.js';
import { resetPasswordOtpTemplate } from './reset-password-otp.template.js';

export function otpTemplate(data: unknown) {
  const result = otpDataSchema.safeParse(data);
  if (!result.success) throw new Error('Invalid OTP email data');
  const expiry = new Date(result.data.expiresAt);
  if (expiry.getTime() <= Date.now()) throw new Error('OTP email expired');
  const purpose = result.data.purpose?.replace(/[ _-]+/g, ' ').toLowerCase();
  if (purpose === 'password reset' || purpose === 'reset password') {
    return resetPasswordOtpTemplate(result.data.otp, expiry);
  }
  return layout(
    purpose ? 'Your SmartHire code' : 'Verify your SmartHire email',
    purpose
      ? `Use this code for ${purpose}.`
      : 'Enter this code on the verification screen to finish signing up.',
    result.data.otp,
    `This code expires on ${expiry.toUTCString()}. Never share it. If you did not request this code, ignore this email.`,
  );
}
