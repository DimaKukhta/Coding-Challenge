import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AccountantGuard } from '../access/accountant.guard';
import { AccountGuard } from '../access/account.guard';
import { CurrentAccount } from '../access/current-account';
import { EmployeeGuard } from '../access/employee.guard';
import type { Account } from '../accounts/accounts';
import { StrictJsonBodyPipe } from '../common/strict-json-body.pipe';
import { ExpenseRequestDto } from './dto/expense-request.dto';
import { MAX_RECEIPT_BYTES, ReceiptUploadDto } from './dto/receipt-upload.dto';
import {
  CommentResponseRequestDto,
  DraftCommentRequestDto,
} from './dto/review-comment-request.dto';
import { ReturnReportRequestDto, ReviewRequestDto } from './dto/review-request.dto';
import { TripRequestDto } from './dto/trip-request.dto';
import { currencies, officeDate } from './report-input';
import {
  archivedDraftComment,
  receiptResponse,
  reportDetail,
  reportHistoryEvent,
  reportListItem,
  reportResponse,
  reviewComment,
} from './reports.mapper';
import { ReportsService } from './reports.service';

const receiptUpload = FileInterceptor('file', {
  // Multer stops when the limit is reached, so allow validation at the exact boundary.
  limits: { fileSize: MAX_RECEIPT_BYTES + 1, files: 1, fields: 0 },
  defParamCharset: 'utf8',
});

@Controller('reports')
@UseGuards(AccountGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  async list(@CurrentAccount() account: Account) {
    return (await this.reports.list(account)).map(reportListItem);
  }

  @Get('options')
  options(@CurrentAccount() account: Account) {
    return { currencies, today: officeDate(account.office) };
  }

  @Get('archived-draft-comments')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccountantGuard)
  async archivedDraftComments(@CurrentAccount() account: Account) {
    return (await this.reports.archivedDraftComments(account)).map(archivedDraftComment);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async report(@CurrentAccount() account: Account, @Param('id', ParseUUIDPipe) id: string) {
    return reportDetail(await this.reports.report(id, account));
  }

  @Get(':id/history')
  @Header('Cache-Control', 'no-store')
  async history(@CurrentAccount() account: Account, @Param('id', ParseUUIDPipe) id: string) {
    return (await this.reports.history(id, account)).map(reportHistoryEvent);
  }

  @Post()
  @UseGuards(EmployeeGuard)
  async create(
    @CurrentAccount() account: Account,
    @Body(StrictJsonBodyPipe) input: TripRequestDto,
  ) {
    return reportResponse(await this.reports.create(account, input));
  }

  @Put(':id')
  @UseGuards(EmployeeGuard)
  async update(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: TripRequestDto,
  ) {
    return reportResponse(await this.reports.update(account, id, input));
  }

  @Post(':id/expenses')
  @UseGuards(EmployeeGuard)
  addExpense(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ExpenseRequestDto,
  ) {
    return this.reports.addExpense(account, id, input);
  }

  @Put(':id/expenses/:expenseId')
  @UseGuards(EmployeeGuard)
  updateExpense(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body(StrictJsonBodyPipe) input: ExpenseRequestDto,
  ) {
    return this.reports.updateExpense(account, id, expenseId, input);
  }

  @Delete(':id/expenses/:expenseId')
  @UseGuards(EmployeeGuard)
  removeExpense(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
  ) {
    return this.reports.removeExpense(account, id, expenseId);
  }

  @Post(':id/expenses/:expenseId/receipts')
  @UseGuards(EmployeeGuard)
  @UseInterceptors(receiptUpload)
  async addReceipt(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @UploadedFile() file: Parameters<typeof ReceiptUploadDto.parse>[0],
  ) {
    return receiptResponse(
      await this.reports.saveReceipt(account, id, expenseId, await ReceiptUploadDto.parse(file)),
    );
  }

  @Get(':id/expenses/:expenseId/receipts/:receiptId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async openReceipt(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    const { receipt, stream } = await this.reports.openReceipt(account, id, expenseId, receiptId);
    const name = encodeURIComponent(receipt.originalName).replace(
      /['()*]/g,
      (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase(),
    );
    return new StreamableFile(stream, {
      type: receipt.mediaType,
      length: receipt.sizeBytes,
      disposition: `attachment; filename="receipt"; filename*=UTF-8''${name}`,
    });
  }

  @Put(':id/expenses/:expenseId/receipts/:receiptId')
  @UseGuards(EmployeeGuard)
  @UseInterceptors(receiptUpload)
  async replaceReceipt(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
    @UploadedFile() file: Parameters<typeof ReceiptUploadDto.parse>[0],
  ) {
    return receiptResponse(
      await this.reports.saveReceipt(
        account,
        id,
        expenseId,
        await ReceiptUploadDto.parse(file),
        receiptId,
      ),
    );
  }

  @Delete(':id/expenses/:expenseId/receipts/:receiptId')
  @UseGuards(EmployeeGuard)
  removeReceipt(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    return this.reports.removeReceipt(account, id, expenseId, receiptId);
  }

  @Post(':id/retry-rates')
  @UseGuards(EmployeeGuard)
  retryRates(@CurrentAccount() account: Account, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.retryRates(account, id);
  }

  @Post(':id/withdraw')
  @UseGuards(EmployeeGuard)
  async withdraw(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ReviewRequestDto,
  ) {
    return reportResponse(await this.reports.review(account, id, input.revision, 'withdraw'));
  }

  @Post(':id/claim')
  @UseGuards(AccountantGuard)
  async claim(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ReviewRequestDto,
  ) {
    return reportResponse(await this.reports.review(account, id, input.revision, 'claim'));
  }

  @Post(':id/release')
  @UseGuards(AccountantGuard)
  async release(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ReviewRequestDto,
  ) {
    return reportResponse(await this.reports.review(account, id, input.revision, 'release'));
  }

  @Post(':id/draft-comments')
  @UseGuards(AccountantGuard)
  async addDraftComment(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: DraftCommentRequestDto,
  ) {
    return reviewComment(await this.reports.saveDraftComment(account, id, input));
  }

  @Put(':id/draft-comments/:commentId')
  @UseGuards(AccountantGuard)
  async updateDraftComment(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body(StrictJsonBodyPipe) input: DraftCommentRequestDto,
  ) {
    return reviewComment(await this.reports.saveDraftComment(account, id, input, commentId));
  }

  @Delete(':id/draft-comments/:commentId')
  @UseGuards(AccountantGuard)
  removeDraftComment(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body(StrictJsonBodyPipe) input: ReviewRequestDto,
  ) {
    return this.reports.removeDraftComment(account, id, input.revision, commentId);
  }

  @Put(':id/comments/:commentId/response')
  @UseGuards(EmployeeGuard)
  async respondToComment(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body(StrictJsonBodyPipe) input: CommentResponseRequestDto,
  ) {
    return reviewComment(await this.reports.respondToComment(account, id, commentId, input));
  }

  @Post(':id/return')
  @UseGuards(AccountantGuard)
  async returnReport(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ReturnReportRequestDto,
  ) {
    return reportResponse(
      await this.reports.review(account, id, input.revision, 'return', input.reason),
    );
  }

  @Post(':id/approve')
  @UseGuards(AccountantGuard)
  async approve(
    @CurrentAccount() account: Account,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(StrictJsonBodyPipe) input: ReviewRequestDto,
  ) {
    return reportResponse(await this.reports.review(account, id, input.revision, 'approve'));
  }

  @Post(':id/submit')
  @UseGuards(EmployeeGuard)
  async submit(@CurrentAccount() account: Account, @Param('id', ParseUUIDPipe) id: string) {
    return reportResponse(await this.reports.submit(account, id));
  }
}
