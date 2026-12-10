import { IsString } from 'class-validator';

export class SignInRequestDto {
  @IsString()
  readonly email!: string;

  @IsString()
  readonly password!: string;
}
