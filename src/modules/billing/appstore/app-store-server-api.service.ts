import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'fs';
import { importPKCS8, SignJWT } from 'jose';

const TOKEN_TTL_SECONDS = 55 * 60;

/** Thin client for Apple's App Store Server API — used by the subscription reconciliation job. */
@Injectable()
export class AppStoreServerApiService {
  private cachedToken?: { value: string; issuedAt: number };

  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return this.config.get<string>('appStore.environment') === 'Production'
      ? 'https://api.storekit.itunes.apple.com'
      : 'https://api.storekit-sandbox.itunes.apple.com';
  }

  async getSubscriptionStatuses(originalTransactionId: string): Promise<any> {
    return this.request(`/inApps/v1/subscriptions/${originalTransactionId}`);
  }

  async getTransactionInfo(transactionId: string): Promise<any> {
    return this.request(`/inApps/v1/transactions/${transactionId}`);
  }

  private async request(path: string): Promise<any> {
    const token = await this.getToken();
    const response = await fetch(`${this.baseUrl}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      throw new Error(`App Store Server API ${path} failed: ${response.status}`);
    }
    return response.json();
  }

  private async getToken(): Promise<string> {
    if (this.cachedToken && Date.now() - this.cachedToken.issuedAt < TOKEN_TTL_SECONDS * 1000) {
      return this.cachedToken.value;
    }

    const keyPath = this.config.get<string>('appStore.privateKeyPath')!;
    const keyId = this.config.get<string>('appStore.keyId')!;
    const issuerId = this.config.get<string>('appStore.issuerId')!;
    const bundleId = this.config.get<string>('appStore.bundleId')!;

    const pkcs8 = readFileSync(keyPath, 'utf8');
    const privateKey = await importPKCS8(pkcs8, 'ES256');

    const value = await new SignJWT({ bid: bundleId })
      .setProtectedHeader({ alg: 'ES256', kid: keyId, typ: 'JWT' })
      .setIssuer(issuerId)
      .setIssuedAt()
      .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
      .setAudience('appstoreconnect-v1')
      .sign(privateKey);

    this.cachedToken = { value, issuedAt: Date.now() };
    return value;
  }
}
