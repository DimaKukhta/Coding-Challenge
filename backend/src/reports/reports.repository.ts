import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, Not, type EntityManager } from 'typeorm';
import type { Account } from '../accounts/accounts';
import { AttachmentEntity } from './entity/attachment.entity';
import { ExchangeRateEntity } from './entity/exchange-rate.entity';
import { ExpenseEntity } from './entity/expense.entity';
import { ReportEventEntity } from './entity/report-event.entity';
import { ReportEntity } from './entity/report.entity';
import { ReviewCommentEntity } from './entity/review-comment.entity';
import type { Currency, PublishedRate, RateFields } from './exchange-rates';
import type { expenseInput, tripInput } from './report-input';
import type { ExpenseRow, ReportDetailRow, ReportRow } from './report-records';

const unresolvedComment = {
  publishedAt: Not(IsNull()),
  responseText: IsNull(),
  resolvedAt: IsNull(),
};

function draftScope(reportId: string, submissionId: string, authorId: string) {
  return { reportId, submissionId, authorId, publishedAt: IsNull() };
}

const totalPence = `CASE WHEN count(*) = count(expense.gbp_pence)
  THEN COALESCE(sum(expense.gbp_pence), 0)::text END`;

@Injectable()
export class ReportsRepository {
  constructor(private readonly database: DataSource) {}

  async list(account: Account) {
    const reports = this.database
      .getRepository(ReportEntity)
      .createQueryBuilder('report')
      .leftJoin('report.assignee', 'assignee')
      .addSelect('assignee.email', 'assigneeEmail');
    if (account.role === 'employee') {
      reports
        .where({ ownerId: account.id })
        .addSelect(
          (comments) =>
            comments
              .from(ReviewCommentEntity, 'comment')
              .select('COUNT(*)::int')
              .where(unresolvedComment)
              .andWhere('comment.reportId = report.id'),
          'unresolvedCommentCount',
        );
    } else {
      reports.where({ status: 'submitted' });
    }
    const { entities, raw } = await reports
      .orderBy('report.endDate', 'DESC', 'NULLS LAST')
      .addOrderBy('report.id')
      .getRawAndEntities<{ assigneeEmail: string | null; unresolvedCommentCount?: number }>();
    return entities.map((report, index) => ({
      ...report,
      assigneeEmail: raw[index].assigneeEmail,
      unresolvedCommentCount: raw[index].unresolvedCommentCount ?? 0,
    }));
  }

  async findVisible(
    manager: EntityManager,
    id: string,
    account: Account,
  ): Promise<
    | (Omit<ReportDetailRow, 'unresolvedCommentCount' | 'comments' | 'draftComments'> &
        ReportEntity)
    | undefined
  > {
    const reports = this.visibleReport(manager, id, account);

    const receipts = reports
      .subQuery()
      .from(AttachmentEntity, 'receipt')
      .select(
        `COALESCE(jsonb_agg(jsonb_build_object(
        'id', receipt.id, 'originalName', receipt.original_name,
        'mediaType', receipt.media_type, 'sizeBytes', receipt.size_bytes
      ) ORDER BY receipt.original_name, receipt.id), '[]'::jsonb)`,
      )
      .where('receipt.expenseId = expense.id')
      .getQuery();

    // Read the report, expenses, receipts and total in the same statement snapshot.
    const {
      entities: [report],
      raw: [detail],
    } = await reports
      .leftJoin('report.assignee', 'assignee')
      .addSelect('assignee.email', 'assigneeEmail')
      .addSelect(
        (expenses) =>
          expenses
            .from(ExpenseEntity, 'expense')
            .select(
              `COALESCE(jsonb_agg(jsonb_build_object(
          'id', expense.id, 'paidOn', expense.paid_on::text, 'description', expense.description,
          'amount', expense.original_amount::text, 'currency', expense.original_currency,
          'rate', expense.fx_rate::text, 'rateDate', expense.fx_rate_on::text,
          'requestedDate', expense.fx_requested_on::text, 'pendingReason', expense.fx_pending_reason,
          'pence', expense.gbp_pence::text,
          'receipts', ${receipts},
          'outsideTrip', expense.paid_on < report.start_date OR expense.paid_on > report.end_date
        ) ORDER BY expense.created_on, expense.id), '[]'::jsonb)`,
            )
            .where('expense.reportId = report.id'),
        'expenses',
      )
      .addSelect(
        (expenses) =>
          expenses
            .from(ExpenseEntity, 'expense')
            .select(totalPence)
            .where('expense.reportId = report.id'),
        'totalPence',
      )
      .getRawAndEntities<{
        expenses: ExpenseRow[];
        totalPence: string | null;
        assigneeEmail: string | null;
      }>();
    return (
      report && {
        ...report,
        assigneeEmail: detail.assigneeEmail,
        expenses: detail.expenses,
        totalPence: detail.totalPence,
      }
    );
  }

  async history(manager: EntityManager, reportId: string) {
    const { entities, raw } = await manager
      .getRepository(ReportEventEntity)
      .createQueryBuilder('event')
      .innerJoin('event.actor', 'actor')
      .innerJoin('event.report', 'report')
      .addSelect('actor.email', 'actorEmail')
      .where('event.reportId = :reportId', { reportId })
      .andWhere('report.firstSubmittedAt IS NOT NULL')
      .andWhere('event.recordedAt >= report.firstSubmittedAt')
      .orderBy('event.recordedAt', 'ASC')
      .addOrderBy('event.id', 'ASC')
      .getRawAndEntities<{ actorEmail: string }>();
    return entities.map((event, index) =>
      Object.assign(event, { actorEmail: raw[index].actorEmail }),
    );
  }

  async expenseSnapshot(manager: EntityManager, reportId: string, expenseId: string) {
    const expense = await manager
      .getRepository(ExpenseEntity)
      .findOneBy({ id: expenseId, reportId });
    if (!expense) return null;
    const receipts = await manager.getRepository(AttachmentEntity).find({
      where: { expenseId },
      select: { id: true, originalName: true },
      order: { originalName: 'ASC', id: 'ASC' },
    });
    return {
      id: expense.id,
      paidOn: expense.paidOn,
      description: expense.description,
      amount: expense.amount,
      currency: expense.currency,
      rate: expense.rate,
      requestedDate: expense.requestedDate,
      rateDate: expense.rateDate,
      pendingReason: expense.pendingReason,
      pence: expense.pence,
      receipts,
    };
  }

  pendingRateExpenseIds(
    manager: EntityManager,
    reportId: string,
    currency: Currency,
    requestedOn: string,
  ) {
    return manager.getRepository(ExpenseEntity).find({
      where: { reportId, currency, createdOn: requestedOn, pence: IsNull() },
      select: { id: true },
      order: { id: 'ASC' },
    });
  }

  async recordChange(
    manager: EntityManager,
    reportId: string,
    actorId: string,
    eventType: string,
    beforeValues: Record<string, unknown> | null,
    afterValues: Record<string, unknown> | null,
    approvedTotalPence: string | null = null,
  ) {
    await manager
      .getRepository(ReportEventEntity)
      .createQueryBuilder()
      .insert()
      .values({
        reportId,
        actorId,
        eventType,
        beforeValues: () => 'CAST(:beforeValues AS jsonb)',
        afterValues: () => 'CAST(:afterValues AS jsonb)',
        approvedTotalPence: () => 'CAST(:approvedTotalPence AS bigint)',
        recordedAt: () => 'clock_timestamp()',
      })
      .setParameters({
        beforeValues: beforeValues === null ? null : JSON.stringify(beforeValues),
        afterValues: afterValues === null ? null : JSON.stringify(afterValues),
        approvedTotalPence,
      })
      .execute();
  }

  async createPublishedReportComment(
    manager: EntityManager,
    reportId: string,
    submissionId: string,
    authorId: string,
    body: string,
  ) {
    const comments = manager.getRepository(ReviewCommentEntity);
    return comments.save(
      comments.create({
        reportId,
        submissionId,
        authorId,
        expenseId: null,
        expenseDescription: null,
        body,
        publishedAt: new Date(),
        responseText: null,
        resolvedAt: null,
      }),
    );
  }

  create(ownerId: string, trip: ReturnType<typeof tripInput>) {
    const reports = this.database.getRepository(ReportEntity);
    return reports.save(reports.create({ ownerId, ...trip }));
  }

  lockOwned(manager: EntityManager, id: string, ownerId: string) {
    return manager
      .getRepository(ReportEntity)
      .createQueryBuilder('report')
      .where({ id, ownerId })
      .setLock('pessimistic_write')
      .getOne();
  }

  lockVisible(manager: EntityManager, id: string, account: Account) {
    return this.visibleReport(manager, id, account).setLock('pessimistic_read').getOne();
  }

  private visibleReport(manager: EntityManager, id: string, account: Account) {
    const report = manager.getRepository(ReportEntity).createQueryBuilder('report').where({ id });
    return account.role === 'employee'
      ? report.andWhere({ ownerId: account.id })
      : report.andWhere("report.status IN ('submitted', 'approved')");
  }

  async update(manager: EntityManager, id: string, trip: ReturnType<typeof tripInput>) {
    const reports = manager.getRepository(ReportEntity);
    await reports.update({ id }, { ...trip });
    return reports.findOneByOrFail({ id });
  }

  async addExpense(
    manager: EntityManager,
    id: string,
    expense: ReturnType<typeof expenseInput>,
    today: string,
    [rate, rateDate, pendingReason]: RateFields,
  ) {
    const created = await manager
      .getRepository(ExpenseEntity)
      .createQueryBuilder()
      .insert()
      .values({
        ...expense,
        reportId: id,
        createdOn: today,
        requestedDate: today,
        rate,
        rateDate,
        pendingReason,
        pence: () => 'round(CAST(:amount AS numeric) * CAST(:rate AS numeric) * 100)::bigint',
      })
      .setParameters({ amount: expense.amount, rate })
      .returning(['id'])
      .execute();
    return { id: created.identifiers[0].id as string };
  }

  async findExpenseRate(manager: EntityManager, id: string, expenseId: string) {
    return manager.getRepository(ExpenseEntity).findOne({
      where: { reportId: id, id: expenseId },
      select: { createdOn: true, currency: true, rate: true, rateDate: true, pendingReason: true },
    });
  }

  async updateExpense(
    manager: EntityManager,
    expenseId: string,
    expense: ReturnType<typeof expenseInput>,
    [rate, rateDate, pendingReason]: RateFields,
  ) {
    await manager
      .getRepository(ExpenseEntity)
      .createQueryBuilder()
      .update()
      .set({
        ...expense,
        requestedDate: () => 'created_on',
        rate,
        rateDate,
        pendingReason,
        pence: () => 'round(CAST(:amount AS numeric) * CAST(:rate AS numeric) * 100)::bigint',
      })
      .setParameters({ amount: expense.amount, rate })
      .where({ id: expenseId })
      .execute();
  }

  async removeExpense(manager: EntityManager, id: string, expenseId: string) {
    const removed = await manager
      .getRepository(ExpenseEntity)
      .delete({ reportId: id, id: expenseId });
    return removed.affected ? { id: expenseId } : undefined;
  }

  expenseExists(manager: EntityManager, reportId: string, id: string) {
    return manager.getRepository(ExpenseEntity).existsBy({ id, reportId });
  }

  countReceipts(manager: EntityManager, expenseId: string) {
    return manager.getRepository(AttachmentEntity).countBy({ expenseId });
  }

  hasReceiptKey(storageKey: string) {
    return this.database.getRepository(AttachmentEntity).existsBy({ storageKey });
  }

  findReceipt(manager: EntityManager, reportId: string, expenseId: string, id: string) {
    return manager
      .getRepository(AttachmentEntity)
      .findOneBy({ id, expenseId, expense: { reportId } });
  }

  listReceiptKeys(manager: EntityManager, expenseId: string) {
    return manager
      .getRepository(AttachmentEntity)
      .find({ where: { expenseId }, select: { storageKey: true } });
  }

  saveReceipt(
    manager: EntityManager,
    input: Omit<AttachmentEntity, 'id' | 'expense'> & { id?: string },
  ) {
    const receipts = manager.getRepository(AttachmentEntity);
    return receipts.save(receipts.create(input));
  }

  async removeReceipt(manager: EntityManager, id: string) {
    await manager.getRepository(AttachmentEntity).delete({ id });
  }

  pendingRates(manager: EntityManager, reportId: string) {
    return manager
      .getRepository(ExpenseEntity)
      .createQueryBuilder('expense')
      .select('expense.currency', 'currency')
      .addSelect('CAST(expense.createdOn AS text)', 'requestedOn')
      .where({ reportId })
      .andWhere('expense.pence IS NULL')
      .distinct(true)
      .orderBy('1')
      .addOrderBy('2')
      .getRawMany<{ currency: Currency; requestedOn: string }>();
  }

  async updatePendingRate(
    manager: EntityManager,
    reportId: string,
    currency: Currency,
    requestedOn: string,
    [rate, rateDate, pendingReason]: RateFields,
  ) {
    await manager
      .getRepository(ExpenseEntity)
      .createQueryBuilder()
      .update()
      .set({
        requestedDate: requestedOn,
        rate,
        rateDate,
        pendingReason,
        pence: () => 'round(original_amount * CAST(:rate AS numeric) * 100)::bigint',
      })
      .setParameter('rate', rate)
      .where({ reportId, currency, createdOn: requestedOn })
      .andWhere('gbp_pence IS NULL')
      .execute();
  }

  findRate(manager: EntityManager, currency: Exclude<Currency, 'GBP'>, requestedOn: string) {
    return manager.getRepository(ExchangeRateEntity).findOneBy({
      baseCurrency: currency,
      quoteCurrency: 'GBP',
      requestedOn,
    });
  }

  async cacheRate(
    manager: EntityManager,
    currency: Exclude<Currency, 'GBP'>,
    requestedOn: string,
    rate: PublishedRate,
  ) {
    await manager
      .getRepository(ExchangeRateEntity)
      .createQueryBuilder()
      .insert()
      .values({ baseCurrency: currency, quoteCurrency: 'GBP', requestedOn, ...rate })
      .orIgnore()
      .execute();
  }

  lockSubmitted(manager: EntityManager, id: string) {
    return manager
      .getRepository(ReportEntity)
      .createQueryBuilder('report')
      .where({ id, status: 'submitted' })
      .setLock('pessimistic_write')
      .getOne();
  }

  lockReturnable(manager: EntityManager, id: string) {
    return manager
      .getRepository(ReportEntity)
      .createQueryBuilder('report')
      .where('report.id = :id AND report.status IN (:...statuses)', {
        id,
        statuses: ['submitted', 'approved'],
      })
      .setLock('pessimistic_write')
      .getOne();
  }

  hasDraftComments(manager: EntityManager, report: ReportEntity, authorId: string) {
    return report.submissionId
      ? manager
          .getRepository(ReviewCommentEntity)
          .existsBy(draftScope(report.id, report.submissionId, authorId))
      : false;
  }

  hasUnresolvedComments(manager: EntityManager, reportId: string) {
    return manager.getRepository(ReviewCommentEntity).existsBy({ reportId, ...unresolvedComment });
  }

  publishedComments(manager: EntityManager, reportId: string) {
    return manager.getRepository(ReviewCommentEntity).find({
      where: { reportId, publishedAt: Not(IsNull()) },
      order: { publishedAt: 'ASC', id: 'ASC' },
    });
  }

  draftComments(manager: EntityManager, reportId: string, submissionId: string, authorId: string) {
    return manager.getRepository(ReviewCommentEntity).find({
      where: draftScope(reportId, submissionId, authorId),
      order: { id: 'ASC' },
    });
  }

  archivedDraftComments(authorId: string) {
    return this.database
      .getRepository(ReviewCommentEntity)
      .createQueryBuilder('comment')
      .innerJoin('comment.report', 'report')
      .where({ authorId, publishedAt: IsNull() })
      .andWhere(
        "(report.status <> 'submitted' OR report.submissionId IS DISTINCT FROM comment.submissionId)",
      )
      .orderBy('comment.reportId')
      .addOrderBy('comment.id')
      .getMany();
  }

  findDraftComment(
    manager: EntityManager,
    reportId: string,
    submissionId: string,
    authorId: string,
    id: string,
  ) {
    return manager
      .getRepository(ReviewCommentEntity)
      .findOneBy({ id, ...draftScope(reportId, submissionId, authorId) });
  }

  findPublishedComment(manager: EntityManager, reportId: string, id: string) {
    return manager
      .getRepository(ReviewCommentEntity)
      .findOneBy({ id, reportId, publishedAt: Not(IsNull()) });
  }

  findExpenseDescription(manager: EntityManager, reportId: string, id: string) {
    return manager
      .getRepository(ExpenseEntity)
      .findOne({ where: { id, reportId }, select: { description: true } });
  }

  saveComment(
    manager: EntityManager,
    input: Pick<
      ReviewCommentEntity,
      'reportId' | 'submissionId' | 'authorId' | 'expenseId' | 'expenseDescription' | 'body'
    > & { id?: string },
  ) {
    const comments = manager.getRepository(ReviewCommentEntity);
    return comments.save(comments.create(input));
  }

  async removeDraftComment(manager: EntityManager, id: string) {
    await manager.getRepository(ReviewCommentEntity).delete({ id });
    return { id };
  }

  async publishDraftComments(
    manager: EntityManager,
    reportId: string,
    submissionId: string,
    authorId: string,
  ) {
    const comments = manager.getRepository(ReviewCommentEntity);
    const drafts = await this.draftComments(manager, reportId, submissionId, authorId);
    if (!drafts.length) return;
    await comments.update(draftScope(reportId, submissionId, authorId), {
      publishedAt: () => 'now()',
    });
    for (const { id, expenseId, expenseDescription, body } of drafts) {
      await this.recordChange(manager, reportId, authorId, 'comment_published', null, {
        commentId: id,
        submissionId,
        expenseId,
        expenseDescription,
        body,
      });
    }
  }

  async respondToComment(
    manager: EntityManager,
    comment: ReviewCommentEntity,
    actorId: string,
    responseText: string | null,
  ) {
    const response = { responseText, resolvedAt: responseText === null ? new Date() : null };
    await manager.getRepository(ReviewCommentEntity).update({ id: comment.id }, response);
    const { resolvedAt } = comment;
    await this.recordChange(
      manager,
      comment.reportId,
      actorId,
      'comment_addressed',
      { commentId: comment.id, responseText: comment.responseText, resolvedAt },
      { commentId: comment.id, ...response },
    );
    return { ...comment, ...response };
  }

  async totalPence(manager: EntityManager, reportId: string) {
    const total = await manager
      .getRepository(ExpenseEntity)
      .createQueryBuilder('expense')
      .select(totalPence, 'pence')
      .where({ reportId })
      .getRawOne<{ pence: string | null }>();
    return total?.pence ?? null;
  }

  async updateReview(
    manager: EntityManager,
    id: string,
    currentStatus: ReportRow['status'],
    revision: number,
    status: ReportRow['status'],
    assigneeId: string | null,
  ) {
    const reports = manager.getRepository(ReportEntity);
    const updated = await reports.update(
      { id, status: currentStatus, revision },
      {
        status,
        assigneeId,
        revision: () => 'revision + 1',
      },
    );
    return updated.affected === 1 ? reports.findOneByOrFail({ id }) : null;
  }

  async recordReview(
    manager: EntityManager,
    actorId: string,
    eventType: string,
    current: ReportEntity,
    report: ReportEntity,
    approvedTotalPence: string | null,
  ) {
    const snapshot = ({ status, revision, assigneeId }: ReportEntity) => ({
      status,
      revision,
      assigneeId,
    });
    await this.recordChange(
      manager,
      report.id,
      actorId,
      eventType,
      snapshot(current),
      snapshot(report),
      approvedTotalPence,
    );
  }

  async markSubmitted(manager: EntityManager, id: string) {
    const reports = manager.getRepository(ReportEntity);
    const lastReturn = await manager.getRepository(ReportEventEntity).findOne({
      where: { reportId: id, eventType: 'returned' },
      order: { recordedAt: 'DESC', id: 'DESC' },
      select: { actorId: true },
    });
    await reports.update(
      { id },
      {
        status: 'submitted',
        assigneeId: lastReturn?.actorId ?? null,
        revision: () => 'revision + 1',
        submissionId: () => 'gen_random_uuid()',
        firstSubmittedAt: () => 'COALESCE(first_submitted_at, now())',
      },
    );
    return reports.findOneByOrFail({ id });
  }

  async recordSubmission(
    manager: EntityManager,
    actorId: string,
    current: ReportRow,
    report: ReportRow,
  ) {
    await this.recordChange(
      manager,
      report.id,
      actorId,
      'submitted',
      { status: current.status, revision: current.revision },
      { status: report.status, revision: report.revision },
    );
  }
}
