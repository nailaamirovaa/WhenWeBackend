import { IsDateString, IsObject, IsOptional, IsString } from 'class-validator';

export class AnalyticsEventDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsObject()
  props?: Record<string, unknown>;

  @IsDateString()
  client_ts!: string;
}
