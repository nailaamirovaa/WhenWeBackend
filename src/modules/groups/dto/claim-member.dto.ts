import { IsString } from 'class-validator';

export class ClaimMemberDto {
  @IsString()
  member_token!: string;
}
