import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { AuthGuard } from './auth.guard';

@Global()
@Module({
  imports: [JwtModule.register({
    global: true,
    secret: process.env.JWT_ACCESS_SECRET || (() => { throw new Error('JWT_ACCESS_SECRET is required'); })(),
  })],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, MfaService],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
