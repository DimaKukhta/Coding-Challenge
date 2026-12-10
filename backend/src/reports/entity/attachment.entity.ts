import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { ExpenseEntity } from './expense.entity';

@Entity('attachments')
@Index('attachments_expense_idx', ['expenseId'])
@Unique('attachments_storage_key_key', ['storageKey'])
@Check(
  'attachments_media_type_check',
  "media_type IN ('image/jpeg', 'image/png', 'application/pdf')",
)
@Check('attachments_size_bytes_check', 'size_bytes > 0')
export class AttachmentEntity {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'attachments_pkey' })
  id!: string;

  @Column('uuid', { name: 'expense_id' })
  expenseId!: string;

  @ManyToOne(() => ExpenseEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'expense_id', foreignKeyConstraintName: 'attachments_expense_id_fkey' })
  expense!: ExpenseEntity;

  @Column('text', { name: 'storage_key' })
  storageKey!: string;

  @Column('text', { name: 'original_name' })
  originalName!: string;

  @Column('text', { name: 'media_type' })
  mediaType!: 'image/jpeg' | 'image/png' | 'application/pdf';

  @Column('integer', { name: 'size_bytes' })
  sizeBytes!: number;
}
