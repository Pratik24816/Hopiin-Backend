import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, UnauthorizedException, BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { AuthToken } from './entities/auth-token.entity';
import { User } from '../users/entities/user.entity';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: jest.Mocked<
    Pick<UsersService, 'findByEmail' | 'create' | 'updateRefreshToken' | 'findById' | 'update'>
  >;
  let jwtService: jest.Mocked<Pick<JwtService, 'signAsync'>>;
  let mailService: jest.Mocked<
    Pick<
      MailService,
      | 'sendWelcomeEmail'
      | 'sendLoginOtpEmail'
      | 'sendEmailVerificationEmail'
      | 'sendPasswordResetOtpEmail'
    >
  >;
  let authTokenRepository: {
    delete: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
  };

  const mockUser: User = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa99',
    email: 'test@example.com',
    username: null,
    fullName: 'Test User',
    bio: null,
    city: 'Ahmedabad',
    area: null,
    latitude: null,
    longitude: null,
    googleId: null,
    hashedPassword: null,
    googlePhotoUrl: null,
    customPhotoUrl: null,
    hashedRefreshToken: null,
    isProfileCompleted: false,
    emailVerifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profilePhoto: '',
  };

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      create: jest.fn(),
      updateRefreshToken: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };

    jwtService = {
      signAsync: jest
        .fn()
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token'),
    };

    mailService = {
      sendWelcomeEmail: jest.fn().mockResolvedValue(undefined),
      sendLoginOtpEmail: jest.fn().mockResolvedValue(undefined),
      sendEmailVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendPasswordResetOtpEmail: jest.fn().mockResolvedValue(undefined),
    };

    authTokenRepository = {
      delete: jest.fn().mockResolvedValue(undefined),
      save: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: MailService, useValue: mailService },
        { provide: getRepositoryToken(AuthToken), useValue: authTokenRepository },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const values: Record<string, string> = {
                'auth.jwtAccessSecret': 'test-access-secret-at-least-32-characters',
                'auth.jwtRefreshSecret': 'test-refresh-secret-at-least-32-characters',
                'auth.jwtAccessExpiration': '15m',
                'auth.jwtRefreshExpiration': '7d',
                'mail.appPublicUrl': 'http://localhost:3000',
              };
              return values[key];
            }),
          },
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  describe('registerWithEmail', () => {
    it('creates a user, sends welcome and verification emails, and returns tokens', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockResolvedValue(mockUser);

      const result = await authService.registerWithEmail({
        email: '  Test@Example.com ',
        password: 'password12',
        fullName: '  Test User ',
      });

      expect(usersService.findByEmail).toHaveBeenCalledWith('test@example.com');
      expect(usersService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'test@example.com',
          fullName: 'Test User',
          googleId: null,
          isProfileCompleted: false,
          emailVerifiedAt: null,
        }),
      );
      expect(mailService.sendWelcomeEmail).toHaveBeenCalledWith('test@example.com', 'Test User');
      expect(mailService.sendEmailVerificationEmail).toHaveBeenCalled();
      expect(result.tokens).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });

    it('throws ConflictException when email already exists', async () => {
      usersService.findByEmail.mockResolvedValue(mockUser);

      await expect(
        authService.registerWithEmail({
          email: 'test@example.com',
          password: 'password12',
          fullName: 'Test User',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('loginWithEmail', () => {
    it('sends OTP for valid credentials', async () => {
      const hashedPassword = await bcrypt.hash('password12', 10);
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword } as User);

      const result = await authService.loginWithEmail({
        email: 'test@example.com',
        password: 'password12',
      });

      expect(result).toEqual({
        requiresOtp: true,
        message: 'A login code was sent to your email.',
        email: 'test@example.com',
      });
      expect(mailService.sendLoginOtpEmail).toHaveBeenCalledWith(
        'test@example.com',
        'Test User',
        expect.stringMatching(/^\d{6}$/),
      );
      expect(authTokenRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'login_otp' }),
      );
    });

    it('throws UnauthorizedException for invalid password', async () => {
      const hashedPassword = await bcrypt.hash('password12', 10);
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword } as User);

      await expect(
        authService.loginWithEmail({
          email: 'test@example.com',
          password: 'wrongpassword',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when user has no password', async () => {
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword: null } as User);

      await expect(
        authService.loginWithEmail({
          email: 'test@example.com',
          password: 'password12',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('verifyLoginOtp', () => {
    it('returns tokens for a valid OTP', async () => {
      const hashedPassword = await bcrypt.hash('password12', 10);
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword } as User);

      const otp = '123456';
      authTokenRepository.findOne.mockResolvedValue({
        id: 'otp-record-id',
        userId: mockUser.id,
        type: 'login_otp',
        tokenHash: require('crypto').createHash('sha256').update(otp).digest('hex'),
        expiresAt: new Date(Date.now() + 600000),
        createdAt: new Date(),
      });

      const result = await authService.verifyLoginOtp('test@example.com', otp);

      expect(result.tokens).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });

    it('throws UnauthorizedException for invalid OTP', async () => {
      const hashedPassword = await bcrypt.hash('password12', 10);
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword } as User);
      authTokenRepository.findOne.mockResolvedValue(null);

      await expect(authService.verifyLoginOtp('test@example.com', '123456')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('requestPasswordReset', () => {
    it('returns requiresOtp even when user is missing (no email leak)', async () => {
      usersService.findByEmail.mockResolvedValue(null);

      const result = await authService.requestPasswordReset('missing@example.com');

      expect(result.requiresOtp).toBe(true);
      expect(result.email).toBe('missing@example.com');
      expect(mailService.sendPasswordResetOtpEmail).not.toHaveBeenCalled();
    });

    it('sends reset OTP email when user has a password', async () => {
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword: 'hash' } as User);

      const result = await authService.requestPasswordReset('test@example.com');

      expect(result.requiresOtp).toBe(true);
      expect(mailService.sendPasswordResetOtpEmail).toHaveBeenCalled();
      expect(authTokenRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'password_reset' }),
      );
    });
  });

  describe('resetPassword', () => {
    it('throws BadRequestException for invalid OTP', async () => {
      usersService.findByEmail.mockResolvedValue({ ...mockUser, hashedPassword: 'hash' } as User);
      authTokenRepository.findOne.mockResolvedValue(null);

      await expect(
        authService.resetPassword('test@example.com', '123456', 'newpassword'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('verifyEmail', () => {
    it('throws BadRequestException for invalid token', async () => {
      authTokenRepository.findOne.mockResolvedValue(null);

      await expect(authService.verifyEmail('bad-token'.padEnd(64, '0'))).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
