import { registerAs } from '@nestjs/config';

export default registerAs('mail', () => ({
  smtpHost: process.env.MAIL_SMTP_HOST || '',
  appPublicUrl: process.env.APP_PUBLIC_URL || 'http://localhost:3000',
}));
