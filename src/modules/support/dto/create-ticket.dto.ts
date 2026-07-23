import { IsString, MaxLength } from 'class-validator';

export class CreateTicketDto {
  @IsString()
  type!: string;

  @IsString()
  @MaxLength(140)
  subject!: string;

  @IsString()
  @MaxLength(4000)
  body!: string;
}
