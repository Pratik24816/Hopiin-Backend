import { registerAs } from '@nestjs/config';

export default registerAs('mail', () => ({
  smtpHost: process.env.SMTP_HOST || process.env.MAIL_SMTP_HOST || '',
  smtpPort: parseInt(process.env.SMTP_PORT || process.env.MAIL_SMTP_PORT || '587', 10),
  smtpUser: process.env.SMTP_USER || process.env.MAIL_SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || process.env.MAIL_SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || process.env.MAIL_FROM || '',
  appPublicUrl: process.env.APP_PUBLIC_URL || 'http://localhost:3000',
}));
