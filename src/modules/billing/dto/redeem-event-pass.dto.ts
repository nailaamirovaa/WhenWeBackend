import { IsString } from 'class-validator';

export class RedeemEventPassDto {
  @IsString()
  transaction_id!: string;

  @IsString()
  event_id!: string;
}
