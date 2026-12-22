import nodemailer, { type Transporter } from 'nodemailer';
import { z } from 'zod';
import type { SmtpConfig } from '../config/env.js';
import type { SendEmailDto } from '../dtos/send-email.dto.js';
import type { IEmailService } from './interfaces/email.service.interface.js';

export class EmailService implements IEmailService {
  constructor(
    private readonly transport: Pick<Transporter, 'sendMail'>,
    private readonly from: string,
  ) {}

  async sendEmail({ to, subject, text, html }: SendEmailDto): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: z.email().parse(to),
      subject,
      text,
      html,
    });
  }
}

export function createEmailService(config: SmtpConfig): IEmailService {
  const secure = config.SMTP_PORT === 465;
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure,
    requireTLS: !secure,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return new EmailService(transport, config.SMTP_FROM);
}
