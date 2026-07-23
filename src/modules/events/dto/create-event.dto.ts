import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';

export class CreateEventDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsDateString()
  starts_at!: string;

  @IsString()
  time_zone!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  duration_min?: number;

  @IsOptional()
  @IsString()
  location_name?: string;

  @IsOptional()
  @IsString()
  location_address?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  min_players?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cost_per_person?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  waitlist_enabled?: boolean;
}
