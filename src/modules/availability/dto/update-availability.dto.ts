import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, Max, Min, ValidateNested } from 'class-validator';
import { AvailabilitySlot, AvailabilityState } from '@prisma/client';

export class AvailabilityEntryDto {
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @IsEnum(AvailabilitySlot)
  slot!: AvailabilitySlot;

  @IsEnum(AvailabilityState)
  state!: AvailabilityState;
}

export class UpdateAvailabilityDto {
  @IsArray()
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityEntryDto)
  entries!: AvailabilityEntryDto[];
}
