import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AccountEntity } from '../../accounts/entity/account.entity';
import type { ReportRow } from '../report-records';

@Entity('reports')
@Index('reports_owner_idx', ['ownerId'])
@Check('reports_status_check', "status IN ('draft', 'submitted', 'returned', 'approved')")
@Check('reports_revision_check', 'revision >= 0')
@Check('reports_dates_order', 'end_date >= start_date')
export class ReportEntity implements ReportRow {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'reports_pkey' })
  id!: string;

  @Column('uuid', { name: 'owner_id' })
  ownerId!: string;

  @ManyToOne(() => AccountEntity, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'owner_id', foreignKeyConstraintName: 'reports_owner_id_fkey' })
  owner!: AccountEntity;

  @Column('text', { nullable: true })
  destination!: string | null;

  @Column('date', { name: 'start_date', nullable: true })
  startDate!: string | null;

  @Column('date', { name: 'end_date', nullable: true })
  endDate!: string | null;

  @Column('text', { nullable: true })
  notes!: string | null;

  @Column('text', { default: 'draft' })
  status!: ReportRow['status'];

  @Column('uuid', { name: 'assignee_id', nullable: true })
  assigneeId!: string | null;

  @ManyToOne(() => AccountEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'assignee_id', foreignKeyConstraintName: 'reports_assignee_id_fkey' })
  assignee!: AccountEntity | null;

  @Column('integer', { default: 0 })
  revision!: number;

  @Column('uuid', { name: 'submission_id', nullable: true })
  submissionId!: string | null;

  @Column('timestamptz', { name: 'first_submitted_at', nullable: true })
  firstSubmittedAt!: Date | null;
}
