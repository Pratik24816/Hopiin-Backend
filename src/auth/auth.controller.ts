import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { GoogleLoginDto } from './dto/google-login.dto';
import { DevLoginDto } from './dto/dev-login.dto';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { VerifyLoginOtpDto } from './dto/verify-login-otp.dto';
import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto';
import { JwtRefreshGuard } from './guards/jwt-refresh.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { GetUser } from '../common/decorators/get-user.decorator';
import { Public } from './guards/public.decorator';

function authPage(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} · Hopiin</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1220; color: #e8eefc; margin: 0; padding: 2rem; }
    main { max-width: 420px; margin: 3rem auto; background: #121a2b; padding: 1.5rem; border-radius: 12px; }
    h1 { font-size: 1.35rem; margin: 0 0 0.75rem; }
    p { color: #a8b3c7; line-height: 1.5; }
    label { display: block; margin: 1rem 0 0.35rem; color: #a8b3c7; font-size: 0.85rem; }
    input { width: 100%; box-sizing: border-box; padding: 0.7rem 0.8rem; border-radius: 8px; border: 1px solid #2a364f; background: #0b1220; color: #e8eefc; }
    button { margin-top: 1.25rem; width: 100%; padding: 0.8rem; border: 0; border-radius: 999px; background: #7AE850; color: #052e16; font-weight: 700; cursor: pointer; }
    .ok { color: #7AE850; }
    .err { color: #ff5a5f; }
  </style>
</head>
<body><main>${bodyHtml}</main></body>
</html>`;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.registerWithEmail(registerDto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() loginDto: LoginDto) {
    return this.authService.loginWithEmail(loginDto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('verify-login-otp')
  @HttpCode(HttpStatus.OK)
  async verifyLoginOtp(@Body() dto: VerifyLoginOtpDto) {
    return this.authService.verifyLoginOtp(dto.email, dto.otp);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 3600000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('verify-reset-otp')
  @HttpCode(HttpStatus.OK)
  async verifyResetOtp(@Body() dto: VerifyResetOtpDto) {
    return this.authService.verifyResetOtp(dto.email, dto.otp);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.email, dto.otp, dto.password);
  }

  /** Optional browser form (app uses in-app OTP + new password screens) */
  @Public()
  @Get('reset-password')
  resetPasswordPage(@Res() res: Response) {
    res.type('html').send(
      authPage(
        'Reset password',
        `<h1>Reset your password</h1>
         <p>Enter the 6-digit code from your email, then choose a new password.</p>
         <form id="f">
           <label>Email</label>
           <input name="email" type="email" required placeholder="you@email.com" />
           <label>Reset code</label>
           <input name="otp" type="text" inputmode="numeric" pattern="\\d{6}" maxlength="6" required placeholder="123456" />
           <label>New password</label>
           <input name="password" type="password" minlength="8" required placeholder="8+ characters" />
           <button type="submit">Update password</button>
           <p id="msg"></p>
         </form>
         <script>
           const f = document.getElementById('f');
           const msg = document.getElementById('msg');
           f.addEventListener('submit', async (e) => {
             e.preventDefault();
             msg.textContent = 'Updating…';
             msg.className = '';
             const fd = new FormData(f);
             try {
               const r = await fetch('/auth/reset-password', {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify({
                   email: fd.get('email'),
                   otp: fd.get('otp'),
                   password: fd.get('password'),
                 }),
               });
               const data = await r.json().catch(() => ({}));
               if (!r.ok) {
                 const m = Array.isArray(data.message) ? data.message.join(', ') : (data.message || 'Reset failed');
                 throw new Error(m);
               }
               msg.className = 'ok';
               msg.textContent = data.message || 'Password updated. You can sign in in the app.';
             } catch (err) {
               msg.className = 'err';
               msg.textContent = err.message || 'Reset failed';
             }
           });
         </script>`,
      ),
    );
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  /** Browser-friendly page for links in verification emails */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Get('verify-email')
  async verifyEmailPage(@Query('token') token: string | undefined, @Res() res: Response) {
    if (!token || token.length !== 64) {
      return res.status(400).type('html').send(
        authPage('Verify email', `<h1 class="err">Invalid link</h1><p>This verification link is missing or malformed.</p>`),
      );
    }

    try {
      await this.authService.verifyEmail(token);
      return res.type('html').send(
        authPage(
          'Verify email',
          `<h1 class="ok">Email verified</h1><p>Your Hopiin email is confirmed. You can return to the app.</p>`,
        ),
      );
    } catch (error) {
      const message =
        error instanceof BadRequestException
          ? String((error.getResponse() as { message?: string }).message || error.message)
          : 'Invalid or expired verification link';
      return res.status(400).type('html').send(
        authPage('Verify email', `<h1 class="err">Could not verify</h1><p>${message}</p>`),
      );
    }
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 3600000 } })
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  async resendVerification(@GetUser('id') userId: string) {
    return this.authService.resendEmailVerification(userId);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  async googleLogin(@Body() googleLoginDto: GoogleLoginDto) {
    return this.authService.signInWithGoogle(googleLoginDto.token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('dev')
  @HttpCode(HttpStatus.OK)
  async devLogin(@Body() dto: DevLoginDto) {
    return this.authService.devLogin(dto.email);
  }

  @Public()
  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @GetUser() user: { id: string; email: string; refreshToken: string },
  ) {
    return this.authService.refreshTokens(user.id, user.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@GetUser('id') userId: string) {
    return this.authService.logout(userId);
  }
}
