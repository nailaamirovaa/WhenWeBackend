import { Matches } from 'class-validator';

export class PhoneStartDto {
  @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone_e164 must be a valid E.164 phone number.' })
  phone_e164!: string;
}
