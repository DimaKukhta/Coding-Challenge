import { BadRequestException, FileTypeValidator, PayloadTooLargeException } from '@nestjs/common';
import type { AttachmentEntity } from '../entity/attachment.entity';

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const receiptTypes = ['image/jpeg', 'image/png', 'application/pdf'] as const;

interface MultipartReceipt {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export class ReceiptUploadDto {
  private constructor(
    readonly bytes: Buffer,
    readonly originalName: string,
    readonly mediaType: AttachmentEntity['mediaType'],
  ) {}

  static async parse(file: MultipartReceipt | undefined): Promise<ReceiptUploadDto> {
    if (!file?.buffer.length) throw new BadRequestException('Select a non-empty receipt file.');
    if (file.buffer.length > MAX_RECEIPT_BYTES) {
      throw new PayloadTooLargeException('Receipts must be 5 MB or smaller.');
    }

    const mediaType = receiptTypes.find((type) => type === file.mimetype);
    if (!mediaType || !(await new FileTypeValidator({ fileType: mediaType }).isValid(file))) {
      throw new BadRequestException(
        'The file content must match its declared JPEG, PNG, or PDF type.',
      );
    }
    return new ReceiptUploadDto(file.buffer, file.originalname, mediaType);
  }
}
