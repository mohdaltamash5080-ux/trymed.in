import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Private file storage. Files are kept in the database so they survive restarts and deploys (the server disk does not),
 * and are never served statically. Files saved before this change are still read from the old disk folder if present.
 */
@Injectable()
export class StorageService {
  constructor(private readonly db: DbService) {}
  private get dir() { return path.resolve(process.env.STORAGE_DIR || './storage-private'); }

  async save(buf: Buffer, ext: string): Promise<string> {
    const key = `${randomUUID()}${ext}`;
    await this.db.query(`INSERT INTO stored_files (key, data) VALUES ($1,$2)`, [key, buf]);
    return key;
  }

  /** Which of these keys have no stored file any more (for example, files saved on the server disk before they were kept in the database). */
  async missing(keys: string[]): Promise<Set<string>> {
    const out = new Set<string>(); if (!keys.length) return out;
    const have = new Set((await this.db.query(`SELECT key FROM stored_files WHERE key = ANY($1::text[])`, [keys])).map((r: any) => r.key));
    for (const k of keys) {
      if (have.has(k) || !/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(k)) { if (!have.has(k)) out.add(k); continue; }
      try { await fs.access(path.join(this.dir, k)); } catch { out.add(k); }
    }
    return out;
  }

  async read(key: string): Promise<Buffer> {
    if (!/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(key)) throw new Error('bad storage key');
    const row = await this.db.one<any>(`SELECT data FROM stored_files WHERE key=$1`, [key]);
    if (row) return row.data;
    try { return await fs.readFile(path.join(this.dir, key)); }
    catch { throw new NotFoundException('This file is no longer stored. Ask the uploader to send it again.'); }
  }
}

const SIGNATURES: [string, number[]][] = [
  ['application/pdf', [0x25, 0x50, 0x44, 0x46]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/jpeg', [0xff, 0xd8, 0xff]],
];

/** Detect type from file content, not from the client-supplied header. */
export function sniffMime(buf: Buffer): { mime: string; ext: string } | null {
  for (const [mime, sig] of SIGNATURES) {
    if (sig.every((b, i) => buf[i] === b)) return { mime, ext: mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg' };
  }
  return null;
}

export interface UploadedFileInfo { buffer: Buffer; originalname: string; size: number }
