import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AddMemberDto {
  @IsString()
  @MaxLength(80)
  display_name!: string;

  @IsOptional()
  @IsString()
  avatar_url?: string;
}
