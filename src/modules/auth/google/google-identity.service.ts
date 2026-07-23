import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ValidationException } from '../../../common/errors/app.exception';

export interface GoogleIdentityPayload {
  sub: string; // Google's stable per-account user id
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

/**
 * Verifies a Google Sign-In id_token: signature (via Google's published JWKS,
 * cached by `jose`), issuer, audience (our OAuth client id), and expiry.
 */
@Injectable()
export class GoogleIdentityService {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly config: ConfigService) {
    this.jwks = createRemoteJWKSet(new URL(this.config.get<string>('google.keysUrl')!));
  }

  async verify(idToken: string): Promise<GoogleIdentityPayload> {
    try {
      const clientId = this.config.get<string>('google.clientId')!;
      const audience = clientId.includes(',') ? clientId.split(',').map((s) => s.trim()) : clientId;

      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience,
      });
      if (!payload.sub) {
        throw new Error('missing sub');
      }
      return payload as GoogleIdentityPayload;
    } catch (err) {
      throw new ValidationException('Invalid Google identity token.', {
        reason: (err as Error).message,
      });
    }
  }
}
