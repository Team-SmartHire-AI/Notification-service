import { layout } from '../layouts/base.layout.js';

export function resetPasswordOtpTemplate(otp: string, expiry: Date) {
  return layout(
    'Reset your SmartHire password',
    'Enter this code on the password reset screen to choose a new password.',
    otp,
    `This code expires on ${expiry.toUTCString()}. Never share it. If you did not request a password reset, you can ignore this email. Your password has not changed.`,
  );
}
