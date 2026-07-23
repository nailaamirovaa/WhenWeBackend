import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsProvider } from './sms-provider.interface';

/**
 * Twilio Verify-backed provider. Twilio Verify manages the OTP lifecycle
 * itself; here we still generate/store/hash our own code (see PhoneVerification)
 * so the rest of the flow — attempts, expiry, resend cooldown — stays provider-agnostic,
 * and just use Twilio purely as the delivery channel via its Messages API.
 */
@Injectable()
export class TwilioSmsProvider implements SmsProvider {
  private readonly logger = new Logger('TwilioSmsProvider');
  private readonly accountSid?: string;
  private readonly authToken?: string;

  constructor(private readonly config: ConfigService) {
    this.accountSid = this.config.get<string>('sms.twilio.accountSid');
    this.authToken = this.config.get<string>('sms.twilio.authToken');
  }

  async sendOtp(phoneE164: string, code: string): Promise<void> {
    if (!this.accountSid || !this.authToken) {
      this.logger.warn('Twilio credentials missing — falling back to console log.');
      this.logger.log(`[DEV OTP] ${phoneE164} -> ${code}`);
      return;
    }

    const from = this.config.get<string>('sms.twilio.fromNumber');
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    const body = new URLSearchParams({
      To: phoneE164,
      From: from ?? '',
      Body: `Your WhenWe code is ${code}. It expires in ${this.config.get('sms.otpTtlMinutes')} minutes.`,
    });

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Twilio send failed: ${response.status} ${text}`);
    }
  }
}
