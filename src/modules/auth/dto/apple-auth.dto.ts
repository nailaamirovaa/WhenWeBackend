import { IsOptional, IsString } from 'class-validator';

export class AppleAuthDto {
  @IsString()
  identity_token!: string;

  @IsOptional()
  @IsString()
  authorization_code?: string;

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
