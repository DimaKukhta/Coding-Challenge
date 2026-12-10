import { IsOptional, IsString } from 'class-validator';

export class TripRequestDto {
  @IsOptional()
  @IsString()
  readonly destination?: string | null;

  @IsOptional()
  @IsString()
  readonly startDate?: string | null;

  @IsOptional()
  @IsString()
  readonly endDate?: string | null;

  @IsOptional()
  @IsString()
  readonly notes?: string | null;
}
