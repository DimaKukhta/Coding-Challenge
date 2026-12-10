import type { AttachmentEntity } from '../entity/attachment.entity';

export type ReceiptResponseDto = Pick<
  AttachmentEntity,
  'id' | 'originalName' | 'mediaType' | 'sizeBytes'
>;
