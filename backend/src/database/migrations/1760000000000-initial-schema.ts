import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1760000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE,
        password_hash text NOT NULL,
        role text NOT NULL CHECK (role IN ('employee', 'accountant')),
        office_timezone text NOT NULL CHECK (office_timezone IN ('Europe/London', 'Europe/Minsk'))
      );

      CREATE TABLE reports (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id),
        destination text,
        start_date date,
        end_date date,
        notes text,
        status text NOT NULL DEFAULT 'draft'
          CHECK (status IN ('draft', 'submitted', 'returned', 'approved')),
        assignee_id uuid REFERENCES users(id),
        revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
        submission_id uuid,
        first_submitted_at timestamptz,
        CONSTRAINT reports_dates_order CHECK (end_date >= start_date)
      );
      CREATE INDEX reports_owner_idx ON reports (owner_id);

      CREATE TABLE expenses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        report_id uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        paid_on date NOT NULL,
        description text NOT NULL,
        original_amount numeric NOT NULL CHECK (
          original_amount > 0
          AND original_amount < 1000000000000
          AND scale(original_amount) <= 2
        ),
        original_currency text NOT NULL CHECK (original_currency IN ('GBP', 'BYN', 'EUR', 'USD')),
        created_on date NOT NULL,
        fx_requested_on date,
        fx_rate numeric CHECK (fx_rate > 0 AND fx_rate < 'Infinity'::numeric),
        fx_rate_on date,
        fx_pending_reason text CHECK (fx_pending_reason IN ('unavailable', 'missing')),
        gbp_pence bigint CHECK (gbp_pence >= 0)
      );
      CREATE INDEX expenses_report_idx ON expenses (report_id);

      CREATE TABLE attachments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        storage_key text NOT NULL UNIQUE,
        original_name text NOT NULL,
        media_type text NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'application/pdf')),
        size_bytes integer NOT NULL CHECK (size_bytes > 0)
      );
      CREATE INDEX attachments_expense_idx ON attachments (expense_id);

      CREATE TABLE review_comments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        report_id uuid NOT NULL REFERENCES reports(id),
        submission_id uuid NOT NULL,
        author_id uuid NOT NULL REFERENCES users(id),
        -- Historical reference survives removal of the expense row.
        expense_id uuid,
        expense_description text,
        body text NOT NULL,
        published_at timestamptz,
        response_text text,
        resolved_at timestamptz
      );
      CREATE INDEX review_comments_report_submission_idx ON review_comments (report_id, submission_id);

      CREATE TABLE report_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        report_id uuid NOT NULL REFERENCES reports(id),
        actor_id uuid NOT NULL REFERENCES users(id),
        event_type text NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now(),
        before_values jsonb,
        after_values jsonb,
        approved_total_pence bigint CHECK (approved_total_pence >= 0)
      );
      CREATE INDEX report_events_report_recorded_idx ON report_events (report_id, recorded_at);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE report_events, review_comments, attachments, expenses, reports, users;
    `);
  }
}
