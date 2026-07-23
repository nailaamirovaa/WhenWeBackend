import { Matches } from 'class-validator';

export class PhoneVerifyDto {
  @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone_e164 must be a valid E.164 phone number.' })
  phone_e164!: string;

  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit numeric code.' })
  code!: string;

  device_id?: string;
  platform?: string;
}
