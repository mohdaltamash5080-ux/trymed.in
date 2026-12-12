import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

export function configure(app: INestApplication) {
  // Behind Caddy (and the website's /api proxy) the real client IP is in X-Forwarded-For; without this every user shares one rate-limit bucket.
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (hops > 0) (app.getHttpAdapter().getInstance() as any).set('trust proxy', hops);
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
}
