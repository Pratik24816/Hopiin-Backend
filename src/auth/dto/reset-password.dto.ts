import { IsString, Length } from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @Length(64, 64, { message: 'Invalid reset token' })
  token: string;

  @IsString()
  @Length(8, 128, { message: 'Password must be at least 8 characters long' })
  password: string;
}
