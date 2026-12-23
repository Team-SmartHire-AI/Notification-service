import type { z } from 'zod';
import type {
  interviewDataSchema,
  otpDataSchema,
  otpEmailEventSchema,
} from '../validators/email.validator.js';

export type OtpEmailDataDto = z.infer<typeof otpDataSchema>;
export type OtpEmailEventDto = z.infer<typeof otpEmailEventSchema>;
export type InterviewEmailDataDto = z.infer<typeof interviewDataSchema>;

export type SendEmailDto =
  [template: 'otp', data: OtpEmailDataDto] | [template: 'interview', data: InterviewEmailDataDto];
