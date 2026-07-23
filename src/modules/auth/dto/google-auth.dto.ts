import { IsOptional, IsString } from 'class-validator';

export class GoogleAuthDto {
  @IsString()
  id_token!: string;

  @IsOptional()
  @IsString()
  full_name?: string;

  @IsOptional()
  @IsString()
  device_id?: string;

  @IsOptional()
  @IsString()
  platform?: string;
}
