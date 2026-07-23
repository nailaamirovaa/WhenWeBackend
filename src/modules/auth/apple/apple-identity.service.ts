import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ValidationException } from '../../../common/errors/app.exception';

export interface AppleIdentityPayload {
  sub: string; // Apple's stable per-app user id
  email?: string;
  email_verified?: string | boolean;
  is_private_email?: string | boolean;
}

/**
 * Verifies a Sign in with Apple identity_token: signature (via Apple's published
 * JWKS, cached by `jose`), issuer, audience (our app's bundle/client id), and expiry.
 */
@Injectable()
export class AppleIdentityService {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly config: ConfigService) {
    this.jwks = createRemoteJWKSet(new URL(this.config.get<string>('apple.keysUrl')!));
  }

  async verify(identityToken: string): Promise<AppleIdentityPayload> {
    try {
      const { payload } = await jwtVerify(identityToken, this.jwks, {
        issuer: this.config.get<string>('apple.issuer'),
        audience: this.config.get<string>('apple.clientId'),
      });
      if (!payload.sub) {
        throw new Error('missing sub');
      }
      return payload as AppleIdentityPayload;
    } catch (err) {
      throw new ValidationException('Invalid Apple identity token.', {
        reason: (err as Error).message,
      });
    }
  }
}
