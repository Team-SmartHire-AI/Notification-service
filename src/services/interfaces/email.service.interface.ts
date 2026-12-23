import type { SendEmailDto } from '../../dtos/send-email.dto.js';

export interface IEmailService {
  sendEmail(to: string, ...message: SendEmailDto): Promise<void>;
}
