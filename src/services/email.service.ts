import { z } from 'zod';
import type { Transporter } from 'nodemailer';
import type { SendEmailDto } from '../dtos/send-email.dto.js';
import type { IEmailService } from './interfaces/email.service.interface.js';
import { renderEmail } from '../templates/template.registry.js';
import { EmailDeliveryError } from '../errors/email-delivery.error.js';

function isRetryableSmtpError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  // A server reply takes precedence over Nodemailer's broader error category.
  if ('responseCode' in error && typeof error.responseCode === 'number') {
    return error.responseCode >= 400 && error.responseCode < 500;
  }
  const transient = [
    'ETIMEDOUT',
    'ECONNECTION',
    'ECONNRESET',
    'ECONNREFUSED',
    'EAI_AGAIN',
    'EPIPE',
  ];
  return ['code', 'errno'].some((key) => {
    const value = Reflect.get(error, key);
    return typeof value === 'string' && transient.includes(value);
  });
}

export class EmailService implements IEmailService {
  constructor(
    private readonly transport: Pick<Transporter, 'sendMail'>,
    private readonly from: string,
  ) {}

  async sendEmail(to: string, ...message: SendEmailDto): Promise<void> {
    const recipient = z.email().parse(to);
    const rendered = renderEmail(...message);
    try {
      await this.transport.sendMail({ from: this.from, to: recipient, ...rendered });
    } catch (error) {
      // SMTP errors can include message content. Never propagate it to a consumer log.
      throw new EmailDeliveryError(isRetryableSmtpError(error));
    }
  }
}
