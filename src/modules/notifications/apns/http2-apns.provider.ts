import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as http2 from 'http2';
import { readFileSync } from 'fs';
import { importPKCS8, SignJWT } from 'jose';
import { ApnsNotification, ApnsProvider } from './apns-provider.interface';

const TOKEN_TTL_MS = 55 * 60 * 1000; // refresh before APNs' 1h cap

/** Token-based (.p8) HTTP/2 APNs client — sandbox and production hosts, per-device environment. */
@Injectable()
export class Http2ApnsProvider implements ApnsProvider, OnModuleDestroy {
  private readonly logger = new Logger('Http2ApnsProvider');
  private providerToken?: { value: string; issuedAt: number };
  private sessions = new Map<string, http2.ClientHttp2Session>();

  constructor(private readonly config: ConfigService) {}

  async send(
    deviceToken: string,
    environment: 'sandbox' | 'production',
    notification: ApnsNotification,
  ): Promise<void> {
    const session = this.getSession(environment);
    const token = await this.getProviderToken();
    const bundleId = this.config.get<string>('apns.bundleId');

    const payload = JSON.stringify({
      aps: {
        alert: { title: notification.title, body: notification.body },
        category: notification.category,
        'interruption-level': notification.bypassQuietHours ? 'time-sensitive' : 'active',
      },
      deep_link: notification.deepLink,
    });

    return new Promise((resolve, reject) => {
      const req = session.request({
        ':method': 'POST',
        ':path': `/3/device/${deviceToken}`,
        authorization: `bearer ${token}`,
        'apns-topic': bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        ...(notification.collapseId ? { 'apns-collapse-id': notification.collapseId } : {}),
      });

      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        const status = (req as any).rstCode ?? 200;
        if (status >= 400) {
          this.logger.warn(`APNs error ${status}: ${body}`);
        }
        resolve();
      });
      req.on('error', (err) => {
        this.logger.error(`APNs request failed: ${err.message}`);
        reject(err);
      });
      req.write(payload);
      req.end();
    });
  }

  private getSession(environment: 'sandbox' | 'production'): http2.ClientHttp2Session {
    const host =
      environment === 'production'
        ? 'https://api.push.apple.com:443'
        : 'https://api.sandbox.push.apple.com:443';

    let session = this.sessions.get(host);
    if (!session || session.closed || session.destroyed) {
      session = http2.connect(host);
      session.on('error', (err) => this.logger.error(`APNs session error: ${err.message}`));
      this.sessions.set(host, session);
    }
    return session;
  }

  private async getProviderToken(): Promise<string> {
    if (this.providerToken && Date.now() - this.providerToken.issuedAt < TOKEN_TTL_MS) {
      return this.providerToken.value;
    }

    const keyPath = this.config.get<string>('apns.privateKeyPath')!;
    const keyId = this.config.get<string>('apns.keyId')!;
    const teamId = this.config.get<string>('apns.teamId')!;
    const pkcs8 = readFileSync(keyPath, 'utf8');
    const privateKey = await importPKCS8(pkcs8, 'ES256');

    const value = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: keyId })
      .setIssuer(teamId)
      .setIssuedAt()
      .sign(privateKey);

    this.providerToken = { value, issuedAt: Date.now() };
    return value;
  }

  onModuleDestroy() {
    for (const session of this.sessions.values()) session.close();
  }
}
