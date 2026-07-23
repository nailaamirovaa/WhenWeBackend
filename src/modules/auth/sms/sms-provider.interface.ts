export const SMS_PROVIDER = 'SMS_PROVIDER';

export interface SmsProvider {
  sendOtp(phoneE164: string, code: string): Promise<void>;
}
