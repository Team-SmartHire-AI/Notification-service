import { z } from 'zod';

export const otpDataSchema = z.object({
  otp: z.string().regex(/^\d{4,10}$/),
  expiresAt: z.iso.datetime({ offset: true }),
});

export const otpEmailEventSchema = otpDataSchema.extend({
  to: z.email(),
  purpose: z.string().trim().min(1).optional(),
});

export const interviewDataSchema = z.object({
  interviewDate: z.iso.date(),
  role: z.string().trim().min(1).max(150),
});
