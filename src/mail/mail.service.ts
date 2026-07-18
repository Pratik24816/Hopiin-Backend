import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendMail(to: string, subject: string, text: string): Promise<void> {
    const smtpHost = this.configService.get<string>('mail.smtpHost');
    if (!smtpHost) {
      this.logger.log(`[dev mail] To: ${to} | Subject: ${subject}\n${text}`);
      return;
    }

    // SMTP can be wired here when MAIL_SMTP_HOST is configured in production.
    this.logger.warn(
      `MAIL_SMTP_HOST is set but SMTP delivery is not implemented yet. Would send to ${to}: ${subject}`,
    );
  }
}
