import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertEnv } from './config/validate-env';
import { configure } from './setup';

async function bootstrap() {
  assertEnv();
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configure(app);
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`TryMed API listening on :${port}`);
}
bootstrap();
