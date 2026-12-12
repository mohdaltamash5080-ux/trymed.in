import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Private local file storage for development. Files are never served statically.
 * Production should swap this for private object storage with expiring signed URLs.
 */
@Injectable()
export class StorageService {
  private get dir() { return path.resolve(process.env.STORAGE_DIR || './storage-private'); }

  async save(buf: Buffer, ext: string): Promise<string> {
    const key = `${randomUUID()}${ext}`;
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(this.dir, key), buf, { mode: 0o600 });
    return key;
  }

  read(key: string): Promise<Buffer> {
    if (!/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(key)) throw new Error('bad storage key');
    return fs.readFile(path.join(this.dir, key));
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
