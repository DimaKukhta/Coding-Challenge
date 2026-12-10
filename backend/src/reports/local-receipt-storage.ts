import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants } from 'node:fs';
import { mkdir, open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ReceiptStorage } from './receipt-storage.interface';

const receiptKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Injectable()
export class LocalReceiptStorage implements ReceiptStorage {
  private readonly directory: string;

  constructor(config: ConfigService) {
    this.directory = resolve(config.get<string>('RECEIPT_STORAGE_DIR')?.trim() || '.receipts');
  }

  async save(key: string, bytes: Buffer) {
    if (!receiptKey.test(key)) throw new Error('Invalid receipt storage key.');
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const file = await open(resolve(this.directory, key), 'wx', 0o600);
    try {
      try {
        await file.writeFile(bytes);
      } finally {
        await file.close();
      }
    } catch (error) {
      await this.discard(key);
      throw error;
    }
  }

  async open(key: string) {
    if (!receiptKey.test(key)) return;
    try {
      const file = await open(
        resolve(this.directory, key),
        constants.O_RDONLY | constants.O_NOFOLLOW,
      );
      return file.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  async discard(key: string) {
    if (!receiptKey.test(key)) return;
    try {
      await unlink(resolve(this.directory, key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
