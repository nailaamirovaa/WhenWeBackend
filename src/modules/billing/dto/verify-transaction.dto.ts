import { IsString } from 'class-validator';

export class VerifyTransactionDto {
  @IsString()
  signed_transaction!: string;
}
