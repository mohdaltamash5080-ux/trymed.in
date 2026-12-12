import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Colour theme preference', () => {
  let app: INestApplication; let db: DbService;
  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService);
  });
  afterAll(async () => { await app.close(); });

  it('remembers the colour theme chosen at sign-up and lets the person change it', async () => {
    const em = `theme${Date.now()}@example.com`; const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({ fullName: 'Theme Test', email: em, password: 'Passw0rd!x', themePreference: 'purple' }).expect(400);   // only default, light or dark
    const r = await agent.post('/auth/register').send({ fullName: 'Theme Test', email: em, password: 'Passw0rd!x', themePreference: 'dark' }).expect(201);
    expect(r.body.user.themePreference).toBe('dark');
    expect((await agent.get('/auth/me').expect(200)).body.themePreference).toBe('dark');
    await request(app.getHttpServer()).patch('/auth/preferences').send({ themePreference: 'light' }).expect(401);
    await agent.patch('/auth/preferences').send({ themePreference: 'neon' }).expect(400);
    await agent.patch('/auth/preferences').send({ themePreference: 'light' }).expect(200);
    // a fresh sign-in on another device gets the saved choice
    const other = request.agent(app.getHttpServer());
    const l = await other.post('/auth/login').send({ email: em, password: 'Passw0rd!x' }).expect(200);
    expect(l.body.user.themePreference).toBe('light');
    // an account created without a choice follows the device
    const em2 = `theme2${Date.now()}@example.com`;
    expect((await request(app.getHttpServer()).post('/auth/register').send({ fullName: 'No Choice', email: em2, password: 'Passw0rd!x' }).expect(201)).body.user.themePreference).toBe('system');
    await db.query(`DELETE FROM users WHERE email = ANY($1)`, [[em, em2]]);
  });
});
