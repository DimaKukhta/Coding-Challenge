import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { AccountEntity } from '../../accounts/entity/account.entity';

@Entity('account_sessions')
@Index('account_sessions_expiration_idx', ['expiresAt'])
export class SessionEntity {
  @PrimaryColumn('text', { name: 'token_hash', primaryKeyConstraintName: 'account_sessions_pkey' })
  tokenHash!: string;

  @Column('uuid', { name: 'user_id' })
  accountId!: string;

  @ManyToOne(() => AccountEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'account_sessions_user_id_fkey' })
  account!: AccountEntity;

  @Column('timestamptz', { name: 'expires_at' })
  expiresAt!: Date;
}
