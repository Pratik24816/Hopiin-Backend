import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OAuth2Client } from 'google-auth-library';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthToken, AuthTokenType } from './entities/auth-token.entity';
import { MailService } from '../mail/mail.service';

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_OTP_TTL_MS = 10 * 60 * 1000;
const LOGIN_OTP_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    @InjectRepository(AuthToken)
    private readonly authTokenRepository: Repository<AuthToken>,
  ) {
    this.googleClient = new OAuth2Client();
  }

  async verifyGoogleToken(idToken: string) {
    const iosClientId = this.configService.get<string>('auth.googleClientIdIos');
    const androidClientId = this.configService.get<string>('auth.googleClientIdAndroid');
    const webClientId = this.configService.get<string>('auth.googleClientIdWeb');

    const audiences = [iosClientId, androidClientId, webClientId].filter((id): id is string => !!id);

    if (audiences.length === 0) {
      throw new Error('Google OAuth Client IDs are not configured on the server');
    }

    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: audiences,
      }) as any;

      const payload = ticket.getPayload();
      if (!payload) {
        throw new Error('Token payload is empty');
      }

      return {
        googleId: payload.sub,
        email: payload.email,
        fullName: payload.name || `${payload.given_name || ''} ${payload.family_name || ''}`.trim(),
        googlePhotoUrl: payload.picture || null,
      };
    } catch (error) {
      throw new UnauthorizedException(`Google OAuth verification failed: ${error.message}`);
    }
  }

  async generateTokens(userId: string, email: string) {
    const payload = { sub: userId, email };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('auth.jwtAccessSecret'),
        expiresIn: this.configService.get<string>('auth.jwtAccessExpiration') as any,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('auth.jwtRefreshSecret'),
        expiresIn: this.configService.get<string>('auth.jwtRefreshExpiration') as any,
      }),
    ]);

    return { accessToken, refreshToken };
  }

  async registerWithEmail(registerDto: RegisterDto) {
    const normalizedEmail = registerDto.email.trim().toLowerCase();
    const existingUser = await this.usersService.findByEmail(normalizedEmail);
    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    const hashedPassword = await bcrypt.hash(registerDto.password, 10);
    const user = await this.usersService.create({
      email: normalizedEmail,
      fullName: registerDto.fullName.trim(),
      hashedPassword,
      googleId: null,
      isProfileCompleted: false,
      emailVerifiedAt: null,
    });

    await this.mailService.sendWelcomeEmail(user.email, user.fullName);
    await this.sendEmailVerification(user);

    const tokens = await this.generateTokens(user.id, user.email);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return { tokens, user };
  }

  async loginWithEmail(loginDto: LoginDto) {
    const normalizedEmail = loginDto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user?.hashedPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(loginDto.password, user.hashedPassword);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const otp = await this.issueLoginOtp(user.id);
    await this.mailService.sendLoginOtpEmail(user.email, user.fullName, otp);

    return {
      requiresOtp: true,
      message: 'A login code was sent to your email.',
      email: user.email,
    };
  }

  async verifyLoginOtp(email: string, otp: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user?.hashedPassword) {
      throw new UnauthorizedException('Invalid email or OTP');
    }

    const record = await this.consumeLoginOtp(user.id, otp);
    if (!record) {
      throw new UnauthorizedException('Invalid or expired OTP');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return { tokens, user };
  }

  async requestPasswordReset(email: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (user?.hashedPassword) {
      const otp = await this.issuePasswordResetOtp(user.id);
      await this.mailService.sendPasswordResetOtpEmail(user.email, user.fullName, otp);
    }

    return {
      requiresOtp: true as const,
      email: normalizedEmail,
      message: 'If an account exists for that email, a reset code was sent.',
    };
  }

  async verifyResetOtp(email: string, otp: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user?.hashedPassword) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const record = await this.findPasswordResetOtp(user.id, otp);
    if (!record) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    return {
      success: true as const,
      email: user.email,
      message: 'Code verified. Choose a new password.',
    };
  }

  async resetPassword(email: string, otp: string, newPassword: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user?.hashedPassword) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const record = await this.consumePasswordResetOtp(user.id, otp);
    if (!record) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.usersService.update(user.id, { hashedPassword });
    await this.usersService.updateRefreshToken(user.id, null);

    return { success: true, message: 'Password updated. Please sign in with your new password.' };
  }

  async verifyEmail(rawToken: string) {
    const record = await this.consumeAuthToken(rawToken, 'email_verify');
    if (!record) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    const user = await this.usersService.update(record.userId, {
      emailVerifiedAt: new Date(),
    });

    return { success: true, user };
  }

  async resendEmailVerification(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (user.emailVerifiedAt) {
      return { success: true, message: 'Email is already verified.' };
    }
    if (!user.hashedPassword) {
      throw new BadRequestException('This account uses Google sign-in and does not need email verification.');
    }

    await this.sendEmailVerification(user);
    return { success: true, message: 'Verification email sent.' };
  }

  async devLogin(email: string) {
    if (process.env.ENABLE_DEV_AUTH !== 'true') {
      throw new ForbiddenException('Dev login is disabled. Set ENABLE_DEV_AUTH=true in backend/.env');
    }

    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException(`No seed user found for ${email}. Run: npm run seed`);
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return { tokens, user };
  }

  async signInWithGoogle(idToken: string) {
    const googleUser = await this.verifyGoogleToken(idToken);

    let user = await this.usersService.findByGoogleId(googleUser.googleId);

    if (!user) {
      user = await this.usersService.findByEmail(googleUser.email);

      if (user) {
        user = await this.usersService.update(user.id, {
          googleId: googleUser.googleId,
          googlePhotoUrl: user.googlePhotoUrl || googleUser.googlePhotoUrl,
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        });
      } else {
        user = await this.usersService.create({
          email: googleUser.email,
          fullName: googleUser.fullName,
          googleId: googleUser.googleId,
          googlePhotoUrl: googleUser.googlePhotoUrl,
          isProfileCompleted: false,
          emailVerifiedAt: new Date(),
        });
        await this.mailService.sendWelcomeEmail(user.email, user.fullName);
      }
    } else {
      const updates: Partial<User> = {};
      if (googleUser.googlePhotoUrl && user.googlePhotoUrl !== googleUser.googlePhotoUrl) {
        updates.googlePhotoUrl = googleUser.googlePhotoUrl;
      }
      if (!user.emailVerifiedAt) {
        updates.emailVerifiedAt = new Date();
      }
      if (Object.keys(updates).length > 0) {
        user = await this.usersService.update(user.id, updates);
      }
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      tokens,
      user,
    };
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const isMatched = await this.usersService.verifyRefreshToken(userId, refreshToken);
    if (!isMatched) {
      throw new ForbiddenException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return tokens;
  }

  async logout(userId: string) {
    await this.usersService.updateRefreshToken(userId, null);
    return { success: true, message: 'Logged out successfully' };
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async issueLoginOtp(userId: string): Promise<string> {
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    await this.authTokenRepository.delete({ userId, type: 'login_otp' });
    await this.authTokenRepository.save({
      userId,
      type: 'login_otp',
      tokenHash: this.hashToken(otp),
      expiresAt: new Date(Date.now() + LOGIN_OTP_TTL_MS),
    });
    return otp;
  }

  private async consumeLoginOtp(userId: string, otp: string): Promise<AuthToken | null> {
    const record = await this.authTokenRepository.findOne({
      where: { userId, type: 'login_otp', tokenHash: this.hashToken(otp) },
    });
    if (!record || record.expiresAt.getTime() < Date.now()) {
      return null;
    }
    await this.authTokenRepository.delete({ id: record.id });
    return record;
  }

  private async issuePasswordResetOtp(userId: string): Promise<string> {
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    await this.authTokenRepository.delete({ userId, type: 'password_reset' });
    await this.authTokenRepository.save({
      userId,
      type: 'password_reset',
      tokenHash: this.hashToken(otp),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_OTP_TTL_MS),
    });
    return otp;
  }

  private async findPasswordResetOtp(userId: string, otp: string): Promise<AuthToken | null> {
    const record = await this.authTokenRepository.findOne({
      where: { userId, type: 'password_reset', tokenHash: this.hashToken(otp) },
    });
    if (!record || record.expiresAt.getTime() < Date.now()) {
      return null;
    }
    return record;
  }

  private async consumePasswordResetOtp(userId: string, otp: string): Promise<AuthToken | null> {
    const record = await this.findPasswordResetOtp(userId, otp);
    if (!record) {
      return null;
    }
    await this.authTokenRepository.delete({ id: record.id });
    return record;
  }

  private async issueAuthToken(
    userId: string,
    type: AuthTokenType,
    ttlMs: number,
  ): Promise<string> {
    const rawToken = randomBytes(32).toString('hex');
    await this.authTokenRepository.delete({ userId, type });
    await this.authTokenRepository.save({
      userId,
      type,
      tokenHash: this.hashToken(rawToken),
      expiresAt: new Date(Date.now() + ttlMs),
    });
    return rawToken;
  }

  private async consumeAuthToken(
    rawToken: string,
    type: AuthTokenType,
  ): Promise<AuthToken | null> {
    const record = await this.authTokenRepository.findOne({
      where: { type, tokenHash: this.hashToken(rawToken) },
    });
    if (!record || record.expiresAt.getTime() < Date.now()) {
      return null;
    }
    await this.authTokenRepository.delete({ id: record.id });
    return record;
  }

  private async sendEmailVerification(user: User): Promise<void> {
    const rawToken = await this.issueAuthToken(user.id, 'email_verify', EMAIL_VERIFY_TTL_MS);
    const appUrl = this.configService.get<string>('mail.appPublicUrl') || 'http://localhost:3000';
    await this.mailService.sendEmailVerificationEmail(
      user.email,
      user.fullName,
      `${appUrl}/auth/verify-email?token=${rawToken}`,
    );
  }
}
