import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { promises as fs } from 'fs';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db/db.service';
import { StorageService } from '../src/common/storage';
import { AuthService } from '../src/auth/auth.service';

describe('Stored files and account deletion', () => {
  let app: INestApplication, storage: StorageService, db: DbService;
  beforeAll(async () => { const m = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = m.createNestApplication(); await app.init(); storage = app.get(StorageService); db = app.get(DbService); });
  afterAll(async () => { await app.close(); });

  it('keeps an uploaded file in the database, not on disk', async () => {
    const buf = Buffer.from([0x25, 0x50, 0x44, 0x46, 1, 2, 3]);
    const key = await storage.save(buf, '.pdf');
    await expect(fs.access(`${process.env.STORAGE_DIR || './storage-private'}/${key}`)).rejects.toBeDefined();
    expect((await storage.read(key)).equals(buf)).toBe(true);
    await db.query(`DELETE FROM stored_files WHERE key=$1`, [key]);
    await expect(storage.read(key)).rejects.toThrow(/no longer stored/);
  });

  it('deletes a customer account without breaking the database rules', async () => {
    const u = await db.one<any>(`INSERT INTO users (email, full_name, role) VALUES ($1,'Delete Me','customer') RETURNING id`, [`del-${Date.now()}@example.com`]);
    await app.get(AuthService).deleteAccount(u.id);
    const r = await db.one<any>(`SELECT full_name, mobile, deleted_at FROM users WHERE id=$1`, [u.id]);
    expect(r.full_name).toBe('Deleted user'); expect(r.deleted_at).toBeTruthy();
    await db.query(`DELETE FROM audit_logs WHERE entity_id=$1`, [u.id]); await db.query(`DELETE FROM users WHERE id=$1`, [u.id]);
  });
});
