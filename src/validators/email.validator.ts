import { z } from 'zod';

export const eventIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,127}$/)
  .refine((id) => !/^\d{4,10}$/.test(id));

export const otpDataSchema = z.object({
  purpose: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9 _-]+$/)
    .optional(),
  otp: z.string().regex(/^\d{4,10}$/),
  expiresAt: z.iso.datetime({ offset: true }),
});

export const otpEmailEventSchema = otpDataSchema.extend({
  to: z.email(),
  eventId: eventIdSchema.optional(),
});

export const interviewDataSchema = z.object({
  interviewDate: z.iso.date(),
  role: z.string().trim().min(1).max(150),
});
