export const APNS_PROVIDER = 'APNS_PROVIDER';

export interface ApnsNotification {
  title: string;
  body: string;
  category: string;
  deepLink: string;
  collapseId?: string;
  bypassQuietHours?: boolean;
}

export interface ApnsProvider {
  send(
    deviceToken: string,
    environment: 'sandbox' | 'production',
    notification: ApnsNotification,
  ): Promise<void>;
}
