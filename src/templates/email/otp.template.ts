import { layout } from '../layouts/base.layout.js';
import { otpDataSchema } from '../../validators/email.validator.js';
export function otpTemplate(data: unknown) {
  const result = otpDataSchema.safeParse(data);
  if (!result.success) throw new Error('Invalid OTP email data');
  const expiry = new Date(result.data.expiresAt);
  if (expiry.getTime() <= Date.now()) throw new Error('OTP email expired');
  return layout(
    'Verify your SmartHire email',
    'Enter this code on the verification screen to finish signing up.',
    result.data.otp,
    `This code expires on ${expiry.toUTCString()}. Never share it. If you did not sign up, ignore this email.`,
  );
}
