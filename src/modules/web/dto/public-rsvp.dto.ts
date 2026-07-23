import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Min, MaxLength } from 'class-validator';
import { RsvpResponse } from '@prisma/client';

export class PublicRsvpDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsEnum(RsvpResponse)
  response!: RsvpResponse;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  guest_count?: number;

  @IsOptional()
  @IsString()
  member_token?: string;
}
