import { IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength, registerDecorator, ValidationOptions } from 'class-validator';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

const COMMON_PASSWORDS = new Set(['password', 'password1', 'password12', 'password123', 'passw0rd', 'qwerty123', 'qwertyuiop', 'qwerty12345', 'iloveyou', 'iloveyou1', 'welcome1', 'welcome123', 'admin123', 'letmein123', 'abc12345', 'abcd1234', '11111111', '12345678', '123456789', '1234567890', '987654321', '00000000', 'trymed123', 'trymed@123', 'india123', 'india@123', 'pass1234', 'test1234', 'changeme']);
/** Rejects passwords that are easy to guess: too common, one repeated character, or letters only / digits only. */
export function weakPasswordReason(pw: string): string | null {
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) return 'That password is too common. Choose a less guessable one';
  if (/^(.)\1+$/.test(pw)) return 'Password cannot be one repeated character';
  if (!/[A-Za-z]/.test(pw) || !/[^A-Za-z]/.test(pw)) return 'Password must include a letter and a number or symbol';
  return null;
}
export function IsStrongPassword(options?: ValidationOptions) {
  return (object: object, propertyName: string) => registerDecorator({
    name: 'isStrongPassword', target: object.constructor, propertyName, options,
    validator: { validate: (v: unknown) => typeof v === 'string' && weakPasswordReason(v) === null, defaultMessage: (a) => weakPasswordReason(String(a?.value ?? '')) ?? 'Choose a stronger password' },
  });
}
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

  /** New accounts only: the password they choose, so they can also log in with it later. */
  @IsOptional() @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(128) @IsStrongPassword()
  password?: string;

  /** New accounts only: optional, not verified. */
  @IsOptional() @IsEmail() @MaxLength(254)
  email?: string;
}

export class RegisterDto {
  @IsString() @MinLength(1) @MaxLength(120) fullName: string;
  @IsEmail() email: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(128) @IsStrongPassword() password: string;
  @IsOptional() @IsIn(THEMES as unknown as string[]) themePreference?: Theme;
}

export class PreferencesDto {
  @IsIn(THEMES as unknown as string[], { message: 'Choose Default, Light or Dark' }) themePreference: Theme;
}

export class ProfileDto {
  @IsString() @MinLength(2, { message: 'Please enter your name' }) @MaxLength(120) fullName: string;
}

export class LoginDto {
  /** A 10-digit mobile number or an email address. */
  @IsOptional() @IsString() @MaxLength(254) identifier?: string;
  /** Older clients send the email here. */
  @IsOptional() @IsEmail() email?: string;
  @IsString() @MaxLength(128) password: string;
}

export class ForgotDto { @IsEmail() email: string; }

export class ResetDto {
  @IsString() @MinLength(20) @MaxLength(200) token: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(128) @IsStrongPassword() password: string;
}

export function normaliseMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(-10);
  return `+91${digits}`;
}

export class OtpResetDto extends OtpRequestDto {
  @Length(6, 6) @Matches(/^[0-9]{6}$/) code: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(128) @IsStrongPassword() password: string;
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
