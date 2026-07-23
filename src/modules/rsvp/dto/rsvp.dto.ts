import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { RsvpResponse } from '@prisma/client';

export class RsvpDto {
  @IsEnum(RsvpResponse)
  response!: RsvpResponse;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  guest_count?: number;
}
