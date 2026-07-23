import { Injectable } from '@nestjs/common';
import { AppleIdentityPayload } from '../src/modules/auth/apple/apple-identity.service';

/** Test double for AppleIdentityService — returns a fixed payload without hitting Apple's real JWKS. */
@Injectable()
export class FakeAppleIdentityService {
  async verify(identityToken: string): Promise<AppleIdentityPayload> {
    return {
      sub: `test-apple-sub-${identityToken}`,
      email: 'golden-path@example.com',
    };
  }
}
