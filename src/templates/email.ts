import type { SendEmailDto } from '../dtos/send-email.dto.js';
import { interviewDataSchema, otpDataSchema } from '../validators/email.validator.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function layout(subject: string, intro: string, highlight: string, detail: string) {
  return {
    subject,
    text: ['SmartHire', subject, intro, highlight, detail].join('\n\n'),
    html: `<!doctype html>
<html lang="en"><body style="background:#f3f6fa;color:#17243b;font:16px/1.6 Arial,sans-serif;padding:24px">
<div style="max-width:520px;margin:auto;background:white;padding:32px;border-radius:12px">
<strong style="color:#155b54">SmartHire</strong>
<h1 style="font-size:22px">${escapeHtml(subject)}</h1>
<p>${escapeHtml(intro)}</p>
<p style="background:#eef7f5;padding:16px;font-size:24px;font-weight:bold;text-align:center">${escapeHtml(highlight)}</p>
<p>${escapeHtml(detail)}</p>
</div></body></html>`,
  };
}

export function renderEmail(...[template, data]: SendEmailDto) {
  switch (template) {
    case 'otp': {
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
    case 'interview': {
      const { role, interviewDate } = interviewDataSchema.parse(data);
      return layout(
        `Interview scheduled for ${interviewDate}`,
        `Your interview for the ${role} position is scheduled.`,
        interviewDate,
        'Please check your calendar invitation for the time and joining details.',
      );
    }
    default:
      throw new Error('Unknown email template');
  }
}
