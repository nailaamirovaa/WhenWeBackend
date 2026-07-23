import { Injectable } from '@nestjs/common';
import { SmsProvider } from '../src/modules/auth/sms/sms-provider.interface';

/** Test double that captures OTP codes instead of sending real SMS. */
@Injectable()
export class FakeSmsProvider implements SmsProvider {
  public sentCodes = new Map<string, string>();

  async sendOtp(phoneE164: string, code: string): Promise<void> {
    this.sentCodes.set(phoneE164, code);
  }
}
