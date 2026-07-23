import { IsEnum, IsString } from 'class-validator';
import { BundleEnv } from '@prisma/client';

export class RegisterDeviceDto {
  @IsString()
  apns_token!: string;

  @IsString()
  device_id!: string;

  @IsEnum(BundleEnv)
  environment!: BundleEnv;
}
