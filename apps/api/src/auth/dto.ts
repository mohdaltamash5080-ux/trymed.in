import { IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
const MOBILE = /^(\+91|91|0)?[6-9][0-9]{9}$/;

export class OtpRequestDto {
  @Matches(MOBILE, { message: 'Enter a valid 10-digit Indian mobile number' })
  mobile: string;
}

export class OtpVerifyDto extends OtpRequestDto {
  @Length(6, 6) @Matches(/^[0-9]{6}$/)
  code: string;

  @IsOptional() @IsString() @MaxLength(120)
  fullName?: string;

  @IsOptional() @IsIn(THEMES as unknown as string[])
  themePreference?: Theme;   // used only if this sign-in creates a new account
}

export class RegisterDto {
  @IsString() @MinLength(1) @MaxLength(120) fullName: string;
  @IsEmail() email: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(128) password: string;
  @IsOptional() @IsIn(THEMES as unknown as string[]) themePreference?: Theme;
}

export class PreferencesDto {
  @IsIn(THEMES as unknown as string[], { message: 'Choose Default, Light or Dark' }) themePreference: Theme;
}

export class ProfileDto {
  @IsString() @MinLength(2, { message: 'Please enter your name' }) @MaxLength(120) fullName: string;
}

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MaxLength(128) password: string;
}

export class ForgotDto { @IsEmail() email: string; }

export class ResetDto {
  @IsString() @MinLength(20) @MaxLength(200) token: string;
  @IsString() @MinLength(8) @MaxLength(128) password: string;
}

export function normaliseMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(-10);
  return `+91${digits}`;
}

export class EmailOtpRequestDto {
  @IsEmail() @MaxLength(254)
  email: string;
}

export class EmailOtpVerifyDto extends EmailOtpRequestDto {
  @IsOptional() @Length(4, 8) @Matches(/^[0-9A-Za-z]{4,8}$/)
  code?: string;

  @IsOptional() @IsString() @MaxLength(120)
  fullName?: string;

  @IsOptional() @IsIn(THEMES as unknown as string[])
  themePreference?: Theme;

  @IsOptional() @IsString() @Length(48, 48) @Matches(/^[0-9a-f]{48}$/)
  ticket?: string;   // given after a correct code for an email with no account yet
}
