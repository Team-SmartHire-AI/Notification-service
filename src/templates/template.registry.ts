import type { SendEmailDto } from '../dtos/send-email.dto.js';
import { otpTemplate } from './email/otp.template.js';
import { interviewTemplate } from './email/interview.template.js';

const templates = { otp: otpTemplate, interview: interviewTemplate } satisfies Record<
  SendEmailDto[0],
  (data: unknown) => unknown
>;

export function renderEmail(...[template, data]: SendEmailDto) {
  if (!Object.hasOwn(templates, template)) throw new Error('Unknown email template');
  return templates[template](data);
}
