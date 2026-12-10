import type { Readable } from 'node:stream';

export const RECEIPT_STORAGE = Symbol('RECEIPT_STORAGE');

export interface ReceiptStorage {
  save(key: string, bytes: Buffer): Promise<void>;
  open(key: string): Promise<Readable | undefined>;
  discard(key: string): Promise<void>;
}
