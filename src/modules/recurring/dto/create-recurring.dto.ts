import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { RecurringTemplateDto } from './recurring-template.dto';

export class CreateRecurringDto {
  @IsOptional()
  @IsString()
  rrule?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: number[];

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'time must be HH:mm' })
  time?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  interval?: number;

  @IsString()
  time_zone!: string;

  @ValidateNested()
  @Type(() => RecurringTemplateDto)
  template!: RecurringTemplateDto;

  // How long before the next occurrence to auto-post the weekly ask, e.g. "3d".
  @IsOptional()
  @Matches(/^\d+d$/)
  ask_offset?: string;
}
