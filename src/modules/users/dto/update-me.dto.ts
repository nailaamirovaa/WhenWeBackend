import { IsOptional, IsString, IsTimeZone } from 'class-validator';

export class UpdateMeDto {
  @IsOptional()
  @IsString()
  full_name?: string;

  @IsOptional()
  @IsString()
  avatar_url?: string;

  @IsOptional()
  @IsString()
  locale?: string;

  @IsOptional()
  @IsTimeZone()
  time_zone?: string;
}
