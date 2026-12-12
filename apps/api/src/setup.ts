import { BadRequestException, INestApplication, ValidationError, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

export function configure(app: INestApplication) {
  // Behind Caddy (and the website's /api proxy) the real client IP is in X-Forwarded-For; without this every user shares one rate-limit bucket.
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (hops > 0) (app.getHttpAdapter().getInstance() as any).set('trust proxy', hops);
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true,
    // Same flat `message` list as before, plus `errors` keyed by field name so forms can mark the exact field that is wrong.
    exceptionFactory: (errs: ValidationError[]) => {
      const errors: Record<string, string[]> = {};
      const walk = (e: ValidationError, prefix = '') => {
        const key = prefix + e.property;
        if (e.constraints) errors[key] = Object.values(e.constraints);
        e.children?.forEach((c) => walk(c, `${key}.`));
      };
      errs.forEach((e) => walk(e));
      return new BadRequestException({ statusCode: 400, error: 'Bad Request', message: Object.values(errors).flat(), errors });
    },
  }));
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
}
