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
import { ReportEntity } from './report.entity';

@Entity('report_events')
@Index('report_events_report_recorded_idx', ['reportId', 'recordedAt'])
@Check('report_events_approved_total_pence_check', 'approved_total_pence >= 0')
export class ReportEventEntity {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'report_events_pkey' })
  id!: string;

  @Column('uuid', { name: 'report_id' })
  reportId!: string;

  @ManyToOne(() => ReportEntity, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'report_id', foreignKeyConstraintName: 'report_events_report_id_fkey' })
  report!: ReportEntity;

  @Column('uuid', { name: 'actor_id' })
  actorId!: string;

  @ManyToOne(() => AccountEntity, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'actor_id', foreignKeyConstraintName: 'report_events_actor_id_fkey' })
  actor!: AccountEntity;

  @Column('text', { name: 'event_type' })
  eventType!: string;

  @Column('timestamptz', { name: 'recorded_at', default: () => 'now()' })
  recordedAt!: Date;

  @Column('jsonb', { name: 'before_values', nullable: true })
  beforeValues!: Record<string, unknown> | null;

  @Column('jsonb', { name: 'after_values', nullable: true })
  afterValues!: Record<string, unknown> | null;

  @Column('bigint', { name: 'approved_total_pence', nullable: true })
  approvedTotalPence!: string | null;
}
