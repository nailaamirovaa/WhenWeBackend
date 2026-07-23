import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { UnauthorizedException } from '../errors/app.exception';

export interface MemberTokenPayload {
  membership_id: string;
  event_id: string;
  group_id: string;
  iat: number;
}

/**
 * Signed, tokenless member identity (§5.3) — lets a web RSVP responder change
 * their answer later without an account, and lets `claim` later prove ownership.
 */
@Injectable()
export class MemberTokenService {
  constructor(private readonly config: ConfigService) {}

  sign(payload: Omit<MemberTokenPayload, 'iat'>): string {
    const full: MemberTokenPayload = { ...payload, iat: Date.now() };
    const body = Buffer.from(JSON.stringify(full)).toString('base64url');
    const signature = this.signature(body);
    return `${body}.${signature}`;
  }

  verify(token: string): MemberTokenPayload {
    const [body, signature] = token.split('.');
    if (!body || !signature) {
      throw new UnauthorizedException('Malformed member token.');
    }
    const expected = this.signature(body);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid member token.');
    }
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  }

  private signature(body: string): string {
    const secret = this.config.get<string>('tokens.memberTokenSecret')!;
    return createHmac('sha256', secret).update(body).digest('base64url');
  }
}
