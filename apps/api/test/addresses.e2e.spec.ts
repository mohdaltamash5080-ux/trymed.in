import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Editing saved addresses', () => {
  let app: INestApplication, db: DbService, a: any, b: any; const stamp = Date.now(); const emails = [`ad${stamp}@example.com`, `ae${stamp}@example.com`];
  const signup = async (email: string) => { const x = request.agent(app.getHttpServer()); await x.post('/auth/register').send({ fullName: 'Addr Tester', email, password: 'longpassword1' }).expect(201); return x; };
  beforeAll(async () => { const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); [a, b] = await Promise.all(emails.map(signup)); });
  afterAll(async () => { const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [emails])).map((r) => r.id); await db.query(`DELETE FROM addresses WHERE user_id = ANY($1::uuid[])`, [ids]); await db.query(`DELETE FROM customer_profiles WHERE user_id = ANY($1::uuid[])`, [ids]); await db.query(`DELETE FROM refresh_sessions WHERE user_id = ANY($1::uuid[])`, [ids]); await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]); await app.close(); });

  it('changes the details and the pin, keeps the location when no new pin is sent, and is private to the owner', async () => {
    const created = (await a.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body;
    const edited = (await a.patch(`/addresses/${created.id}`).send({ label: 'work', line1: '9 New Road, 2nd floor', line2: 'Near the park', pincode: '110025' }).expect(200)).body;
    expect(edited).toMatchObject({ label: 'work', line1: '9 New Road, 2nd floor', line2: 'Near the park', isDefault: true });
    expect(edited.lat).toBeCloseTo(28.5605, 3); // no new pin: location kept
    const moved = (await a.patch(`/addresses/${created.id}`).send({ label: 'work', line1: '9 New Road', pincode: '110025', lat: 28.57, lng: 77.3 }).expect(200)).body;
    expect(moved.lat).toBeCloseTo(28.57, 3);
    await b.patch(`/addresses/${created.id}`).send({ label: 'home', line1: 'Hijack attempt', pincode: '110025' }).expect(404);
    await a.patch(`/addresses/${created.id}`).send({ label: 'home', line1: 'x', pincode: '12' }).expect(400);
  });
});
