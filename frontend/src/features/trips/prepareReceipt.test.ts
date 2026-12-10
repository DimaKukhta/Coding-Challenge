// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { prepareReceipt } from './prepareReceipt';

const MB = 1024 * 1024;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('rejects photos over 20 MB without decoding them and rejects an unsupported type', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  const photo = new File([new Uint8Array(20 * MB + 1)], 'receipt.jpg', { type: 'image/jpeg' });
  const text = new File(['Receipt'], 'receipt.txt', { type: 'text/plain' });
  await expect(prepareReceipt(photo)).rejects.toThrow('Receipt photos must be 20 MB or smaller.');
  await expect(prepareReceipt(text)).rejects.toThrow('Select a JPEG, PNG, or PDF receipt.');
  expect(decode).not.toHaveBeenCalled();
});

test('keeps a PDF at 5 MB unchanged and rejects a PDF one byte larger', async () => {
  const contents = new Uint8Array(5 * MB);
  const file = new File([contents], 'receipt.pdf', { type: 'application/pdf' });
  const oversized = new File([contents, ' '], 'receipt.pdf', { type: 'application/pdf' });
  await expect(prepareReceipt(file)).resolves.toBe(file);
  await expect(prepareReceipt(oversized)).rejects.toThrow('PDF receipts must be 5 MB or smaller.');
});

test('decodes a photo at 20 MB, preserves aspect ratio, and reduces an oversize encoding', async () => {
  const close = vi.fn();
  const decode = vi.fn().mockResolvedValue({ width: 4000, height: 3000, close });
  vi.stubGlobal('createImageBitmap', decode);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  const sizes: string[] = [];
  const compressed = new Blob(['image'], { type: 'image/jpeg' });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
  ) {
    sizes.push(`${this.width}×${this.height}`);
    done(
      sizes.length === 1
        ? new Blob([new Uint8Array(5 * MB + 1)], { type: compressed.type })
        : compressed,
    );
  });

  const photo = new File([new Uint8Array(20 * MB)], 'receipt.jpg', { type: 'image/jpeg' });
  await expect(prepareReceipt(photo)).resolves.toBe(compressed);
  expect(decode).toHaveBeenCalledWith(photo);
  expect(sizes).toEqual(['2560×1920', '2048×1536']);
  expect(close).toHaveBeenCalledOnce();
});
