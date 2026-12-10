import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { Account, AccountRole, OfficeTimezone } from '../accounts';

@Entity('users')
@Unique('users_email_key', ['email'])
@Check('users_role_check', "role IN ('employee', 'accountant')")
@Check('users_office_timezone_check', "office_timezone IN ('Europe/London', 'Europe/Minsk')")
export class AccountEntity implements Account {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'users_pkey' })
  id!: string;

  @Column('text')
  email!: string;

  @Column('text', { name: 'password_hash', select: false })
  passwordHash!: string;

  @Column('text')
  role!: AccountRole;

  @Column('text', { name: 'office_timezone' })
  office!: OfficeTimezone;
}
