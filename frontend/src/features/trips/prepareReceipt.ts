const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const MAX_PHOTO_EDGE = 2560;

export async function prepareReceipt(file: File): Promise<Blob> {
  if (file.size === 0) throw new Error('Select a non-empty receipt file.');
  if (file.type === 'application/pdf') {
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('PDF receipts must be 5 MB or smaller.');
    return file;
  }
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
    throw new Error('Select a JPEG, PNG, or PDF receipt.');
  }
  if (file.size > MAX_PHOTO_BYTES) throw new Error('Receipt photos must be 20 MB or smaller.');

  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This receipt photo could not be opened.');
  });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo compression is unavailable in this browser.');

    let scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(image.width, image.height));
    const minimumScale = Math.min(scale, 1280 / Math.max(image.width, image.height));
    for (;;) {
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const compressed = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob?.type === file.type) resolve(blob);
            else reject(new Error('This receipt photo could not be compressed.'));
          },
          file.type,
          0.9,
        );
      });
      if (compressed.size <= MAX_UPLOAD_BYTES) return compressed;
      if (scale === minimumScale)
        throw new Error('The photo could not be compressed to 5 MB. Try cropping it.');
      scale = Math.max(minimumScale, scale * 0.8);
    }
  } finally {
    image.close();
  }
}
