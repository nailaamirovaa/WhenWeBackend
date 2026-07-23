import { IsOptional, IsString } from 'class-validator';

export class InstallIntentDto {
  @IsOptional()
  @IsString()
  member_token?: string;

  @IsOptional()
  @IsString()
  source?: string;
}
