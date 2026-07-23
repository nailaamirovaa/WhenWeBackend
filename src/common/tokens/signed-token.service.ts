import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { UnauthorizedException } from '../errors/app.exception';

/** Generic short-lived HMAC-signed token, e.g. for the realtime web RSVP socket connection. */
@Injectable()
export class SignedTokenService {
  constructor(private readonly config: ConfigService) {}

  sign(payload: Record<string, unknown>, ttlSeconds: number): string {
    const full = { ...payload, exp: Date.now() + ttlSeconds * 1000 };
    const body = Buffer.from(JSON.stringify(full)).toString('base64url');
    return `${body}.${this.signature(body)}`;
  }

  verify<T extends Record<string, unknown>>(token: string): T {
    const [body, signature] = token.split('.');
    if (!body || !signature) throw new UnauthorizedException('Malformed token.');

    const expected = this.signature(body);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid token signature.');
    }

    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      throw new UnauthorizedException('Token expired.');
    }
    return payload;
  }

  private signature(body: string): string {
    const secret = this.config.get<string>('tokens.shareTokenSecret')!;
    return createHmac('sha256', secret).update(body).digest('base64url');
  }
}
