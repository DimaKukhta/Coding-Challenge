import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AccountEntity } from '../../accounts/entity/account.entity';
import { ReportEntity } from './report.entity';

@Entity('review_comments')
@Index('review_comments_report_submission_idx', ['reportId', 'submissionId'])
export class ReviewCommentEntity {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'review_comments_pkey' })
  id!: string;

  @Column('uuid', { name: 'report_id' })
  reportId!: string;

  @ManyToOne(() => ReportEntity, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'report_id', foreignKeyConstraintName: 'review_comments_report_id_fkey' })
  report!: ReportEntity;

  @Column('uuid', { name: 'submission_id' })
  submissionId!: string;

  @Column('uuid', { name: 'author_id' })
  authorId!: string;

  @ManyToOne(() => AccountEntity, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'author_id', foreignKeyConstraintName: 'review_comments_author_id_fkey' })
  author!: AccountEntity;

  // This historical ID survives deletion of the expense.
  @Column('uuid', { name: 'expense_id', nullable: true })
  expenseId!: string | null;

  @Column('text', { name: 'expense_description', nullable: true })
  expenseDescription!: string | null;

  @Column('text')
  body!: string;

  @Column('timestamptz', { name: 'published_at', nullable: true })
  publishedAt!: Date | null;

  @Column('text', { name: 'response_text', nullable: true })
  responseText!: string | null;

  @Column('timestamptz', { name: 'resolved_at', nullable: true })
  resolvedAt!: Date | null;
}
