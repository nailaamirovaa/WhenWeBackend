import { IsString } from 'class-validator';

export class AppleWebhookDto {
  @IsString()
  signedPayload!: string;
}
