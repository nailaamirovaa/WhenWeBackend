import { IsString, MaxLength } from 'class-validator';

export class CreateFeatureSuggestionDto {
  @IsString()
  @MaxLength(140)
  subject!: string;

  @IsString()
  @MaxLength(4000)
  body!: string;
}
