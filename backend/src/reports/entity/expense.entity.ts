import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Currency, PendingRateReason } from '../exchange-rates';
import { ReportEntity } from './report.entity';

@Entity('expenses')
@Index('expenses_report_idx', ['reportId'])
@Check(
  'expenses_original_amount_check',
  'original_amount > 0 AND original_amount < 1000000000000 AND scale(original_amount) <= 2',
)
@Check('expenses_original_currency_check', "original_currency IN ('GBP', 'BYN', 'EUR', 'USD')")
@Check('expenses_fx_rate_check', "fx_rate > 0 AND fx_rate < 'Infinity'::numeric")
@Check('expenses_fx_pending_reason_check', "fx_pending_reason IN ('unavailable', 'missing')")
@Check('expenses_gbp_pence_check', 'gbp_pence >= 0')
export class ExpenseEntity {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'expenses_pkey' })
  id!: string;

  @Column('uuid', { name: 'report_id' })
  reportId!: string;

  @ManyToOne(() => ReportEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'report_id', foreignKeyConstraintName: 'expenses_report_id_fkey' })
  report!: ReportEntity;

  @Column('date', { name: 'paid_on' })
  paidOn!: string;

  @Column('text')
  description!: string;

  @Column('numeric', { name: 'original_amount' })
  amount!: string;

  @Column('text', { name: 'original_currency' })
  currency!: Currency;

  @Column('date', { name: 'created_on' })
  createdOn!: string;

  @Column('date', { name: 'fx_requested_on', nullable: true })
  requestedDate!: string | null;

  @Column('numeric', { name: 'fx_rate', nullable: true })
  rate!: string | null;

  @Column('date', { name: 'fx_rate_on', nullable: true })
  rateDate!: string | null;

  @Column('text', { name: 'fx_pending_reason', nullable: true })
  pendingReason!: PendingRateReason | null;

  @Column('bigint', { name: 'gbp_pence', nullable: true })
  pence!: string | null;
}
