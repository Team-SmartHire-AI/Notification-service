import type { OtpEmailEventDto } from '../dtos/send-email.dto.js';
import type { IEmailService } from '../services/interfaces/email.service.interface.js';

export function createOtpEmailHandler(emailService: IEmailService) {
  return async ({ to, otp, expiresAt, purpose }: OtpEmailEventDto): Promise<void> => {
    await emailService.sendEmail(to, 'otp', { otp, expiresAt, purpose });
  };
}
