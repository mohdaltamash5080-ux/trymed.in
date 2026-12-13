import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { StorageService } from '../src/common/storage';

describe('Lost uploaded files are flagged', () => {
  let app: INestApplication, db: DbService, storage: StorageService;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init();
    db = app.get(DbService); storage = app.get(StorageService);
  });
  afterAll(async () => { await app.close(); });

  it('reports which stored keys have no file', async () => {
    const buf = Buffer.from('%PDF-1.4 test'); const key = await storage.save(buf, '.pdf');
    const gone = '00000000-0000-4000-8000-000000000000.pdf';
    const lost = await storage.missing([key, gone, 'not-a-key']);
    expect(lost.has(key)).toBe(false); expect(lost.has(gone)).toBe(true); expect(lost.has('not-a-key')).toBe(true);
    expect((await storage.missing([])).size).toBe(0);
    await db.query(`DELETE FROM stored_files WHERE key=$1`, [key]);
  });
});
