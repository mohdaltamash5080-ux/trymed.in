import { onlinePaymentsLive } from '../payments/live';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { EmailOtpService } from './email-otp.service';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser, MfaExempt, Roles } from './auth.guard';
import { EmailOtpRequestDto, EmailOtpVerifyDto, ForgotDto, LoginDto, OtpRequestDto, OtpResetDto, OtpVerifyDto, PreferencesDto, ProfileDto, RegisterDto, ResetDto } from './dto';

const prod = () => process.env.NODE_ENV === 'production';
const MFA_ROLES = ['admin', 'pharmacy_owner', 'pharmacist', 'pharmacy_staff', 'delivery_partner'] as const;
function setCookies(res: Response, s: { accessToken: string; refreshToken: string }) {
  const base = { httpOnly: true, sameSite: 'lax' as const, secure: prod(), path: '/' };
  res.cookie('access_token', s.accessToken, { ...base, maxAge: 15 * 60_000 });
  res.cookie('refresh_token', s.refreshToken, { ...base, maxAge: 30 * 86400_000 });
}

const isMobile = (req: Request) => req.headers['x-client'] === 'mobile';
/** Web clients get httpOnly cookies. Native apps (header X-Client: mobile) get the tokens in the body to keep in secure storage. */
function finish(req: Request, res: Response, s: { user: unknown; accessToken: string; refreshToken: string }, extra: object = {}) {
  if (isMobile(req)) return { user: s.user, accessToken: s.accessToken, refreshToken: s.refreshToken, ...extra };
  setCookies(res, s); return { user: s.user, ...extra };
}
const refreshTokenOf = (req: Request) => req.cookies?.refresh_token ?? (isMobile(req) && typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined);

class CodeDto { @IsString() @MinLength(6) @MaxLength(12) code: string; }

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly mfa: MfaService, private readonly emailOtp: EmailOtpService) {}

  @Post('otp/request') @HttpCode(200) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  otpRequest(@Body() dto: OtpRequestDto) { return this.auth.requestOtp(dto.mobile); }

  @Post('otp/verify') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async otpVerify(@Body() dto: OtpVerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.verifyOtp(dto.mobile, dto.code, dto.fullName, dto.themePreference, dto.password, dto.email);
    if ('newUser' in s) return { newUser: true };   // code is correct; the app now asks for a name and sends the same code again
    return finish(req, res, s);
  }

  @Post('password/reset-by-otp') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async resetByOtp(@Body() dto: OtpResetDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return finish(req, res, await this.auth.resetPasswordByOtp(dto.mobile, dto.code, dto.password));
  }

  @Post('email-otp/request') @HttpCode(200) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  emailOtpRequest(@Body() dto: EmailOtpRequestDto) { return this.emailOtp.request(dto.email); }

  @Post('email-otp/verify') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async emailOtpVerify(@Body() dto: EmailOtpVerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!dto.code && !dto.ticket) throw new BadRequestException('Enter the code from your email');
    const s = await this.emailOtp.verify(dto.email, dto.code, dto.fullName, dto.themePreference, dto.ticket);
    return finish(req, res, s);
  }

  @Post('register') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.register(dto.fullName, dto.email.toLowerCase(), dto.password, dto.themePreference);
    return finish(req, res, s);
  }

  @Post('login') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const who = (dto.identifier ?? dto.email ?? '').trim();
    if (!who) throw new BadRequestException('Enter your mobile number or email');
    const s = await this.auth.login(who, dto.password);
    return finish(req, res, s);
  }

  @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.refresh(refreshTokenOf(req));
    return finish(req, res, s);
  }

  @Post('logout') @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(refreshTokenOf(req));
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });
    return { ok: true };
  }

  @Post('password/forgot') @HttpCode(200) @Throttle({ default: { limit: 3, ttl: 60_000 } })
  forgot(@Body() dto: ForgotDto) { return this.auth.forgotPassword(dto.email.toLowerCase()); }

  @Post('password/reset') @HttpCode(200)
  async reset(@Body() dto: ResetDto) { await this.auth.resetPassword(dto.token, dto.password); return { ok: true }; }

  /** Public: which sign-in methods work right now, so the apps do not offer one that cannot deliver codes. */
  /** Saves the person's colour theme so it follows them to every device. Harmless, so it is allowed before MFA is completed. */
  @Patch('preferences') @UseGuards(AuthGuard) @MfaExempt() @HttpCode(200)
  preferences(@CurrentUser() u: { id: string }, @Body() dto: PreferencesDto) { return this.auth.setTheme(u.id, dto.themePreference); }

  /** Lets a person set their name (new accounts are asked for it at sign-up; older mobile accounts may still have a placeholder). */
  @Patch('profile') @UseGuards(AuthGuard) @MfaExempt() @HttpCode(200)
  profile(@CurrentUser() u: { id: string }, @Body() dto: ProfileDto) { return this.auth.setName(u.id, dto.fullName); }

  @Get('config') signInConfig() { return { otpAvailable: this.auth.otpAvailable(), emailOtpAvailable: this.emailOtp.available(), onlinePayments: onlinePaymentsLive() }; }

  @Get('me') @UseGuards(AuthGuard) @MfaExempt()
  me(@CurrentUser() u: { id: string; mfa?: boolean }) { return this.auth.me(u.id, u.mfa === true); }

  // ---- administrator multi-factor authentication (authenticator app, TOTP) ----
  @Post('mfa/setup') @UseGuards(AuthGuard) @Roles(...MFA_ROLES) @MfaExempt() @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async mfaSetup(@CurrentUser() u: { id: string }) { const me = await this.auth.me(u.id); return this.mfa.setup(u.id, me.email ?? me.fullName); }

  @Post('mfa/enable') @UseGuards(AuthGuard) @Roles(...MFA_ROLES) @MfaExempt() @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async mfaEnable(@CurrentUser() u: { id: string }, @Body() d: CodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.mfa.enable(u.id, d.code);
    const s = await this.auth.upgradeSession(u.id, refreshTokenOf(req));
    return finish(req, res, s, { recoveryCodes: r.recoveryCodes });
  }

  @Post('mfa/verify') @UseGuards(AuthGuard) @Roles(...MFA_ROLES) @MfaExempt() @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async mfaVerify(@CurrentUser() u: { id: string }, @Body() d: CodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.mfa.verify(u.id, d.code);
    const s = await this.auth.upgradeSession(u.id, refreshTokenOf(req));
    return finish(req, res, s, { usedRecoveryCode: r.recovery });
  }

  /** Opt-in MFA can be turned off with a valid code (administrators cannot turn it off). */
  @Post('mfa/disable') @UseGuards(AuthGuard) @Roles('pharmacy_owner', 'pharmacist', 'pharmacy_staff', 'delivery_partner') @MfaExempt() @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async mfaDisable(@CurrentUser() u: { id: string }, @Body() d: CodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.mfa.disable(u.id, d.code);
    const s = await this.auth.upgradeSession(u.id, refreshTokenOf(req));
    return finish(req, res, s);
  }

  @Delete('account') @UseGuards(AuthGuard)
  async del(@CurrentUser() u: { id: string }, @Res({ passthrough: true }) res: Response) {
    await this.auth.deleteAccount(u.id);
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });
    return { ok: true };
  }
}
