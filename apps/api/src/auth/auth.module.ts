import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { SmsService } from './sms.service';
import { EmailOtpService } from './email-otp.service';
import { AuthGuard } from './auth.guard';

@Global()
@Module({
  imports: [JwtModule.register({
    global: true,
    secret: process.env.JWT_ACCESS_SECRET || (() => { throw new Error('JWT_ACCESS_SECRET is required'); })(),
  })],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, MfaService, SmsService, EmailOtpService],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
