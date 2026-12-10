import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

const revisionMessage = 'Revision must be a non-negative integer within the supported range.';

export class ReviewRequestDto {
  @IsInt({ message: revisionMessage })
  @Min(0, { message: revisionMessage })
  @Max(2147483647, { message: revisionMessage })
  readonly revision!: number;
}

export class ReturnReportRequestDto extends ReviewRequestDto {
  @IsOptional()
  @IsString()
  readonly reason?: string | null;
}
