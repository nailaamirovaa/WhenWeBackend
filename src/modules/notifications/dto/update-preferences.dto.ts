import { IsBoolean, IsOptional, Matches } from 'class-validator';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdatePreferencesDto {
  @IsOptional()
  @IsBoolean()
  new_game_posted?: boolean;

  @IsOptional()
  @IsBoolean()
  rsvp_changes?: boolean;

  @IsOptional()
  @IsBoolean()
  game_confirmed?: boolean;

  @IsOptional()
  @IsBoolean()
  day_before_nudge?: boolean;

  @IsOptional()
  @IsBoolean()
  weekly_recurring_ask?: boolean;

  @IsOptional()
  @IsBoolean()
  attendance_check?: boolean;

  @IsOptional()
  @Matches(TIME_RE, { message: 'quiet_start must be HH:mm' })
  quiet_start?: string;

  @IsOptional()
  @Matches(TIME_RE, { message: 'quiet_end must be HH:mm' })
  quiet_end?: string;
}
