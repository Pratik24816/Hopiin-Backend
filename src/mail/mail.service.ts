import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private transporterChecked = false;

  constructor(private readonly configService: ConfigService) {}

  async sendMail(to: string, subject: string, text: string, html?: string): Promise<void> {
    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.log(`[dev mail] To: ${to} | Subject: ${subject}\n${text}`);
      return;
    }

    const from =
      this.configService.get<string>('mail.smtpFrom') ||
      this.configService.get<string>('mail.smtpUser') ||
      'noreply@hopiin.app';

    try {
      await transporter.sendMail({
        from,
        to,
        subject,
        text,
        html: html ?? this.textToHtml(text),
      });
      this.logger.log(`Email sent to ${to}: ${subject}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to send email to ${to}: ${message}`);
      throw new InternalServerErrorException('Failed to send email. Please try again later.');
    }
  }

  async sendWelcomeEmail(to: string, fullName: string): Promise<void> {
    const subject = 'Welcome to Hopiin!';
    const text = [
      `Hi ${fullName},`,
      '',
      'Welcome to Hopiin — we\'re glad you\'re here!',
      '',
      'Discover activities near you, join plans with people in your city, and host your own events.',
      '',
      'Open the app and complete your profile to get started.',
      '',
      'See you out there,',
      'The Hopiin Team',
    ].join('\n');

    await this.sendMail(to, subject, text);
  }

  async sendLoginOtpEmail(to: string, fullName: string, otp: string): Promise<void> {
    const subject = 'Your Hopiin login code';
    const text = [
      `Hi ${fullName},`,
      '',
      'Use this one-time code to sign in to Hopiin:',
      '',
      otp,
      '',
      'This code expires in 10 minutes.',
      '',
      'If you did not try to sign in, you can safely ignore this email.',
      '',
      'The Hopiin Team',
    ].join('\n');

    await this.sendMail(to, subject, text);
  }

  async sendEmailVerificationEmail(
    to: string,
    fullName: string,
    verificationLink: string,
  ): Promise<void> {
    const subject = 'Verify your Hopiin email';
    const text = [
      `Hi ${fullName},`,
      '',
      'Thanks for signing up. Verify your email to secure your account.',
      '',
      `Verification link: ${verificationLink}`,
      '',
      'This link expires in 24 hours.',
    ].join('\n');

    await this.sendMail(to, subject, text);
  }

  async sendPasswordResetOtpEmail(to: string, fullName: string, otp: string): Promise<void> {
    const subject = 'Your Hopiin password reset code';
    const text = [
      `Hi ${fullName},`,
      '',
      'Use this one-time code to reset your Hopiin password:',
      '',
      otp,
      '',
      'This code expires in 10 minutes.',
      '',
      'If you did not request a password reset, you can safely ignore this email.',
      '',
      'The Hopiin Team',
    ].join('\n');

    await this.sendMail(to, subject, text);
  }

  private getTransporter(): Transporter | null {
    if (this.transporterChecked) {
      return this.transporter;
    }

    this.transporterChecked = true;
    const host = this.configService.get<string>('mail.smtpHost');
    if (!host) {
      return null;
    }

    const port = this.configService.get<number>('mail.smtpPort') ?? 587;
    const user = this.configService.get<string>('mail.smtpUser');
    const pass = this.configService.get<string>('mail.smtpPass');

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user && pass ? { user, pass } : undefined,
    });

    return this.transporter;
  }

  private textToHtml(text: string): string {
    return text
      .split('\n')
      .map(line => (line.trim() === '' ? '<br/>' : `<p>${this.escapeHtml(line)}</p>`))
      .join('');
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
