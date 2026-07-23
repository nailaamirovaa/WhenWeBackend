import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ActivityType } from '@prisma/client';

export class CreateGroupDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsEnum(ActivityType)
  activity_type!: ActivityType;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  activity_label?: string;

  @IsOptional()
  @IsString()
  emoji?: string;
}
