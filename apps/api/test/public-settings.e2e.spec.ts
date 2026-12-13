import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';

describe('Public delivery terms', () => {
  let app: INestApplication;
  beforeAll(async () => { const m = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = m.createNestApplication({ rawBody: true }); configure(app); await app.init(); });
  afterAll(async () => { await app.close(); });
  it('shows the fee rules without signing in, and nothing else from settings', async () => {
    const r = await request(app.getHttpServer()).get('/settings/delivery').expect(200);
    expect(Object.keys(r.body).sort()).toEqual(['deliveryFeePaise', 'freeDeliveryAbovePaise', 'platformFeePaise']);
    expect(r.body.freeDeliveryAbovePaise).toBeGreaterThan(0);
  });
});
