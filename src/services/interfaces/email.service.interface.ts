import type { SendEmailDto } from '../../dtos/send-email.dto.js';

export interface IEmailService {
  sendEmail(message: SendEmailDto): Promise<void>;
}
