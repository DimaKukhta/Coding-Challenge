import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { DataSource, type EntityManager } from 'typeorm';
import type { Account } from '../accounts/accounts';
import type { ExpenseRequestDto } from './dto/expense-request.dto';
import type {
  CommentResponseRequestDto,
  DraftCommentRequestDto,
} from './dto/review-comment-request.dto';
import type { ReceiptUploadDto } from './dto/receipt-upload.dto';
import type { TripRequestDto } from './dto/trip-request.dto';
import type { AttachmentEntity } from './entity/attachment.entity';
import type { ReportEntity } from './entity/report.entity';
import { ExchangeRates, rateFields, type RateFields } from './exchange-rates';
import { RECEIPT_STORAGE, type ReceiptStorage } from './receipt-storage.interface';
import { expenseInput, officeDate, optionalText, tripInput } from './report-input';
import { ReportsRepository } from './reports.repository';

const reviewChanges = {
  claim: { status: 'submitted', event: 'claimed' },
  release: { status: 'submitted', event: 'released' },
  withdraw: { status: 'draft', event: 'withdrawn' },
  return: { status: 'returned', event: 'returned' },
  approve: { status: 'approved', event: 'approved' },
} as const;

const reviewConflict =
  'The report is no longer available for this action or its revision has changed.';

function tripValues(report: ReportEntity) {
  return {
    destination: report.destination,
    startDate: report.startDate,
    endDate: report.endDate,
    notes: report.notes,
  };
}

function receiptValues(receipt: {
  id: string;
  originalName: string;
  mediaType: string;
  sizeBytes: number;
}) {
  return {
    id: receipt.id,
    originalName: receipt.originalName,
    mediaType: receipt.mediaType,
    sizeBytes: receipt.sizeBytes,
  };
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly database: DataSource,
    private readonly repository: ReportsRepository,
    private readonly rates: ExchangeRates,
    @Inject(RECEIPT_STORAGE) private readonly receiptStorage: ReceiptStorage,
  ) {}

  list(account: Account) {
    return this.repository.list(account);
  }

  report(id: string, account: Account) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const report = await this.repository.findVisible(manager, id, account);
      if (!report) throw new NotFoundException();
      const comments = await this.repository.publishedComments(manager, id);
      const draftComments =
        account.role === 'accountant' && report.status === 'submitted' && report.submissionId
          ? await this.repository.draftComments(manager, id, report.submissionId, account.id)
          : [];
      const unresolvedCommentCount = comments.filter(
        ({ responseText, resolvedAt }) => responseText === null && resolvedAt === null,
      ).length;
      return { ...report, comments, draftComments, unresolvedCommentCount };
    });
  }

  history(id: string, account: Account) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      if (!(await this.repository.findVisible(manager, id, account))) throw new NotFoundException();
      return this.repository.history(manager, id);
    });
  }

  archivedDraftComments(account: Account) {
    return this.repository.archivedDraftComments(account.id);
  }

  saveDraftComment(
    account: Account,
    id: string,
    input: DraftCommentRequestDto,
    commentId?: string,
  ) {
    const body = optionalText(input.body, 'Comment');
    if (!body) throw new BadRequestException('Comment text is required.');
    const expenseId = input.expenseId ?? null;
    return this.database.transaction(async (manager) => {
      const submissionId = await this.lockCommentSubmission(manager, id, input.revision);
      if (commentId) {
        const previous = await this.repository.findDraftComment(
          manager,
          id,
          submissionId,
          account.id,
          commentId,
        );
        if (!previous) throw new NotFoundException();
        return this.repository.saveComment(manager, { ...previous, body });
      }
      const expense = expenseId
        ? await this.repository.findExpenseDescription(manager, id, expenseId)
        : null;
      if (expenseId && !expense) throw new NotFoundException();
      return this.repository.saveComment(manager, {
        reportId: id,
        submissionId,
        authorId: account.id,
        expenseId,
        expenseDescription: expense?.description ?? null,
        body,
      });
    });
  }

  removeDraftComment(account: Account, id: string, revision: number, commentId: string) {
    return this.database.transaction(async (manager) => {
      const submissionId = await this.lockCommentSubmission(manager, id, revision);
      const draft = await this.repository.findDraftComment(
        manager,
        id,
        submissionId,
        account.id,
        commentId,
      );
      if (!draft) throw new NotFoundException();
      return this.repository.removeDraftComment(manager, draft.id);
    });
  }

  respondToComment(
    account: Account,
    id: string,
    commentId: string,
    input: CommentResponseRequestDto,
  ) {
    const responseText = optionalText(input.responseText, 'Response');
    if (input.resolved ? input.responseText !== undefined : !responseText) {
      throw new BadRequestException('Write a response or mark the comment as resolved.');
    }
    return this.database.transaction(async (manager) => {
      await this.lockDraft(manager, id, account.id);
      const comment = await this.repository.findPublishedComment(manager, id, commentId);
      if (!comment) throw new NotFoundException();
      return this.repository.respondToComment(manager, comment, account.id, responseText);
    });
  }

  private async lockCommentSubmission(manager: EntityManager, id: string, revision: number) {
    const report = await this.repository.lockSubmitted(manager, id);
    if (!report?.submissionId || report.revision !== revision)
      throw new ConflictException(reviewConflict);
    return report.submissionId;
  }

  create(account: Account, trip: TripRequestDto) {
    return this.repository.create(account.id, tripInput(trip));
  }

  update(account: Account, id: string, input: TripRequestDto) {
    const trip = tripInput(input);
    return this.database.transaction(async (manager) => {
      const current = await this.lockDraft(manager, id, account.id);
      const before = tripValues(current);
      const updated = await this.repository.update(manager, id, trip);
      const after = tripValues(updated);
      if (current.firstSubmittedAt && JSON.stringify(before) !== JSON.stringify(after)) {
        await this.repository.recordChange(
          manager,
          id,
          account.id,
          'report_changed',
          before,
          after,
        );
      }
      return updated;
    });
  }

  addExpense(account: Account, id: string, input: ExpenseRequestDto) {
    const today = officeDate(account.office);
    const expense = expenseInput(input, today);
    return this.database.transaction(async (manager) => {
      const report = await this.lockDraft(manager, id, account.id);
      const result = await this.rates.lookup(manager, expense.currency, today);
      const created = await this.repository.addExpense(
        manager,
        id,
        expense,
        today,
        rateFields(result),
      );
      if (report.firstSubmittedAt) {
        const after = await this.repository.expenseSnapshot(manager, id, created.id);
        await this.repository.recordChange(manager, id, account.id, 'expense_added', null, after);
      }
      return created;
    });
  }

  updateExpense(account: Account, id: string, expenseId: string, input: ExpenseRequestDto) {
    const expense = expenseInput(input, officeDate(account.office));
    return this.database.transaction(async (manager) => {
      const report = await this.lockDraft(manager, id, account.id);
      const before = await this.repository.expenseSnapshot(manager, id, expenseId);
      if (!before) throw new NotFoundException();
      const previous = await this.repository.findExpenseRate(manager, id, expenseId);
      if (!previous) throw new NotFoundException();
      const fields: RateFields =
        previous.currency === expense.currency
          ? [previous.rate, previous.rateDate, previous.pendingReason]
          : rateFields(await this.rates.lookup(manager, expense.currency, previous.createdOn));
      await this.repository.updateExpense(manager, expenseId, expense, fields);
      if (report.firstSubmittedAt) {
        const after = await this.repository.expenseSnapshot(manager, id, expenseId);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          await this.repository.recordChange(
            manager,
            id,
            account.id,
            'expense_changed',
            before,
            after,
          );
        }
      }
      return { id: expenseId };
    });
  }

  async removeExpense(account: Account, id: string, expenseId: string) {
    const { removed, receipts } = await this.database.transaction(async (manager) => {
      const report = await this.lockDraft(manager, id, account.id);
      const before = await this.repository.expenseSnapshot(manager, id, expenseId);
      if (!before) throw new NotFoundException();
      const receipts = await this.repository.listReceiptKeys(manager, expenseId);
      const removed = await this.repository.removeExpense(manager, id, expenseId);
      if (!removed) throw new NotFoundException();
      if (report.firstSubmittedAt) {
        await this.repository.recordChange(
          manager,
          id,
          account.id,
          'expense_removed',
          before,
          null,
        );
      }
      return { removed, receipts };
    });
    await Promise.all(receipts.map(({ storageKey }) => this.discardReceipt(storageKey)));
    return removed;
  }

  async openReceipt(account: Account, id: string, expenseId: string, receiptId: string) {
    let stream: Readable | undefined;
    try {
      return await this.database.transaction(async (manager) => {
        // Keep visibility and the file reference stable until storage has opened the stream.
        if (!(await this.repository.lockVisible(manager, id, account)))
          throw new NotFoundException();
        const receipt = await this.requireReceipt(manager, id, expenseId, receiptId);
        stream = await this.receiptStorage.open(receipt.storageKey);
        if (!stream) throw new NotFoundException('The receipt file is missing.');
        return { receipt, stream };
      });
    } catch (error) {
      stream?.destroy();
      throw error;
    }
  }

  async saveReceipt(
    account: Account,
    id: string,
    expenseId: string,
    upload: ReceiptUploadDto,
    receiptId?: string,
  ) {
    const storageKey = randomUUID();
    let saved = false;
    let previousKey: string | undefined;
    let previousReceipt: AttachmentEntity | undefined;
    let receipt;
    try {
      receipt = await this.database.transaction(async (manager) => {
        const report = await this.lockDraft(manager, id, account.id);
        if (receiptId) {
          previousReceipt = await this.requireReceipt(manager, id, expenseId, receiptId);
          previousKey = previousReceipt.storageKey;
        } else {
          if (!(await this.repository.expenseExists(manager, id, expenseId)))
            throw new NotFoundException();
          if ((await this.repository.countReceipts(manager, expenseId)) >= 5) {
            throw new ConflictException('Each expense can have up to five receipts.');
          }
        }

        await this.receiptStorage.save(storageKey, upload.bytes);
        saved = true;
        const savedReceipt = await this.repository.saveReceipt(manager, {
          id: receiptId,
          expenseId,
          storageKey,
          originalName: upload.originalName,
          mediaType: upload.mediaType,
          sizeBytes: upload.bytes.length,
        });
        if (report.firstSubmittedAt) {
          await this.repository.recordChange(
            manager,
            id,
            account.id,
            receiptId ? 'attachment_replaced' : 'attachment_added',
            previousReceipt ? receiptValues(previousReceipt) : null,
            receiptValues(savedReceipt),
          );
        }
        return savedReceipt;
      });
    } catch (error) {
      if (saved) {
        // A lost connection can leave the commit outcome unknown to the caller.
        const inUse = await this.repository.hasReceiptKey(storageKey).catch(() => {
          this.logger.error(
            `Could not verify whether receipt storage key ${storageKey} is still referenced.`,
          );
          return true;
        });
        if (!inUse) await this.discardReceipt(storageKey);
      }
      throw error;
    }
    if (previousKey) await this.discardReceipt(previousKey);
    return receipt;
  }

  async removeReceipt(account: Account, id: string, expenseId: string, receiptId: string) {
    const receipt = await this.database.transaction(async (manager) => {
      const report = await this.lockDraft(manager, id, account.id);
      const receipt = await this.requireReceipt(manager, id, expenseId, receiptId);
      await this.repository.removeReceipt(manager, receipt.id);
      if (report.firstSubmittedAt) {
        await this.repository.recordChange(
          manager,
          id,
          account.id,
          'attachment_removed',
          receiptValues(receipt),
          null,
        );
      }
      return receipt;
    });
    await this.discardReceipt(receipt.storageKey);
    return { id: receipt.id };
  }

  private async requireReceipt(
    manager: EntityManager,
    id: string,
    expenseId: string,
    receiptId: string,
  ) {
    const receipt = await this.repository.findReceipt(manager, id, expenseId, receiptId);
    if (!receipt) throw new NotFoundException();
    return receipt;
  }

  private async discardReceipt(key: string) {
    try {
      await this.receiptStorage.discard(key);
    } catch (error) {
      this.logger.error(`Receipt cleanup failed for storage key ${key}: ${String(error)}`);
    }
  }

  retryRates(account: Account, id: string) {
    return this.database.transaction(async (manager) => {
      const report = await this.lockDraft(manager, id, account.id);
      return { pending: (await this.refreshPending(manager, report, account.id)) === 'pending' };
    });
  }

  async submit(account: Account, id: string) {
    const result = await this.database.transaction(async (manager) => {
      const current = await this.lockDraft(manager, id, account.id);
      if (!current.destination || !current.startDate || !current.endDate) {
        throw new ConflictException(
          'Fill in the destination and both trip dates before submitting.',
        );
      }
      if (current.endDate > officeDate(account.office)) {
        throw new ConflictException('You can submit starting on the trip end date.');
      }
      if (await this.repository.hasUnresolvedComments(manager, id)) {
        throw new ConflictException('Address all published comments before submitting.');
      }
      const rates = await this.refreshPending(manager, current, account.id);
      if (rates !== 'ready') return { rates } as const;

      const report = await this.repository.markSubmitted(manager, id);
      await this.repository.recordSubmission(manager, account.id, current, report);
      return { rates, report } as const;
    });
    if (result.rates === 'ready') return result.report;
    throw new ConflictException(
      result.rates === 'updated'
        ? 'Rates updated. Review the GBP total before submitting.'
        : 'Exchange rates are pending.',
    );
  }

  review(
    account: Account,
    id: string,
    revision: number,
    action: keyof typeof reviewChanges,
    inputReason?: string | null,
  ) {
    const reason = optionalText(inputReason, 'Return reason');
    return this.database.transaction(async (manager) => {
      const current =
        action === 'withdraw'
          ? await this.repository.lockOwned(manager, id, account.id)
          : action === 'return'
            ? await this.repository.lockReturnable(manager, id)
            : await this.repository.lockSubmitted(manager, id);
      if (!current && action === 'withdraw') throw new NotFoundException();
      const validStatus =
        action === 'return'
          ? current?.status === 'submitted' || current?.status === 'approved'
          : current?.status === 'submitted';
      if (!current || !validStatus || current.revision !== revision) {
        throw new ConflictException(reviewConflict);
      }

      const reopeningApprovedReport = action === 'return' && current.status === 'approved';
      if (reopeningApprovedReport && !reason) {
        throw new BadRequestException('A reason is required to return an approved report.');
      }

      if (action === 'claim' && current.assigneeId !== null) {
        throw new ConflictException('This report is already assigned.');
      }
      if (action === 'release' && current.assigneeId !== account.id) {
        throw new ConflictException('Only the assigned accountant can release this report.');
      }
      let total: string | null = null;
      if (action === 'approve') {
        if (await this.repository.hasDraftComments(manager, current, account.id)) {
          throw new ConflictException('Clear your draft return comments before approving.');
        }
        total = await this.repository.totalPence(manager, id);
        if (total === null) throw new ConflictException('Exchange rates are pending.');
      }

      const { status, event } = reviewChanges[action];
      const assigneeId = action === 'claim' || action === 'approve' ? account.id : null;
      const updated = await this.repository.updateReview(
        manager,
        id,
        current.status,
        revision,
        status,
        assigneeId,
      );
      if (!updated) throw new ConflictException(reviewConflict);
      await this.repository.recordReview(manager, account.id, event, current, updated, total);
      if (action === 'return' && current.submissionId) {
        await this.repository.publishDraftComments(manager, id, current.submissionId, account.id);
      }
      if (reopeningApprovedReport && current.submissionId && reason) {
        const comment = await this.repository.createPublishedReportComment(
          manager,
          id,
          current.submissionId,
          account.id,
          reason,
        );
        await this.repository.recordChange(manager, id, account.id, 'comment_published', null, {
          commentId: comment.id,
          submissionId: current.submissionId,
          expenseId: null,
          expenseDescription: null,
          body: comment.body,
        });
      }
      return updated;
    });
  }

  private async lockDraft(manager: EntityManager, id: string, ownerId: string) {
    const report = await this.repository.lockOwned(manager, id, ownerId);
    if (!report) throw new NotFoundException();
    if (report.status !== 'draft' && report.status !== 'returned') {
      throw new ConflictException('The report is locked.');
    }
    return report;
  }

  private async refreshPending(
    manager: EntityManager,
    report: ReportEntity,
    actorId: string,
  ): Promise<'pending' | 'updated' | 'ready'> {
    const expenses = await this.repository.pendingRates(manager, report.id);
    let pending = false;
    for (const { currency, requestedOn } of expenses) {
      const result = await this.rates.lookup(manager, currency, requestedOn);
      const ids = report.firstSubmittedAt
        ? await this.repository.pendingRateExpenseIds(manager, report.id, currency, requestedOn)
        : [];
      const before = await Promise.all(
        ids.map(({ id }) => this.repository.expenseSnapshot(manager, report.id, id)),
      );
      await this.repository.updatePendingRate(
        manager,
        report.id,
        currency,
        requestedOn,
        rateFields(result),
      );
      for (let index = 0; index < ids.length; index += 1) {
        const after = await this.repository.expenseSnapshot(manager, report.id, ids[index].id);
        const previous = before[index] ?? null;
        if (JSON.stringify(previous) !== JSON.stringify(after)) {
          await this.repository.recordChange(
            manager,
            report.id,
            actorId,
            'expense_rate_updated',
            previous,
            after,
          );
        }
      }
      pending ||= 'reason' in result;
    }
    if (pending) return 'pending';
    return expenses.length ? 'updated' : 'ready';
  }
}
