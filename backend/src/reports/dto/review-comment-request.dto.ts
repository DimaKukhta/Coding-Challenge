import { Equals, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';
import { ReviewRequestDto } from './review-request.dto';

export class DraftCommentRequestDto extends ReviewRequestDto {
  @IsString()
  readonly body!: string;

  @IsOptional()
  @Matches(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i, {
    message: 'Expense ID must be a UUID.',
  })
  readonly expenseId?: string | null;
}

export class CommentResponseRequestDto {
  @ValidateIf((_input, value) => value !== undefined)
  @IsString()
  readonly responseText?: string;

  @ValidateIf((_input, value) => value !== undefined)
  @Equals(true)
  readonly resolved?: true;
}
