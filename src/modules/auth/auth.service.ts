import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UnauthorizedException } from '../../common/errors/app.exception';
import { AppleIdentityService } from './apple/apple-identity.service';
import { GoogleIdentityService } from './google/google-identity.service';
import {
  composeRefreshToken,
  generateRefreshSecret,
  parseRefreshToken,
} from './refresh-token.util';

export interface DeviceContext {
  deviceId?: string;
  platform?: string;
  userAgent?: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly appleIdentityService: AppleIdentityService,
    private readonly googleIdentityService: GoogleIdentityService,
  ) {}

  // ── Sign in with Apple ───────────────────────────────────────────────

  async authenticateWithApple(
    identityToken: string,
    fullName: string | undefined,
    device: DeviceContext,
  ): Promise<{ user: any; is_new: boolean; tokens: TokenPair }> {
    const payload = await this.appleIdentityService.verify(identityToken);

    const existing = await this.prisma.user.findUnique({ where: { appleUserId: payload.sub } });
    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          appleUserId: payload.sub,
          email: payload.email,
          fullName,
        },
      }));

    const tokens = await this.issueTokenPair(user.id, device);
    return { user, is_new: !existing, tokens };
  }

  // ── Sign in with Google ──────────────────────────────────────────────

  async authenticateWithGoogle(
    idToken: string,
    fullName: string | undefined,
    device: DeviceContext,
  ): Promise<{ user: any; is_new: boolean; tokens: TokenPair }> {
    const payload = await this.googleIdentityService.verify(idToken);

    const existing = await this.prisma.user.findUnique({ where: { googleUserId: payload.sub } });
    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          googleUserId: payload.sub,
          email: payload.email,
          fullName: fullName ?? payload.name,
          avatarUrl: payload.picture,
        },
      }));

    const tokens = await this.issueTokenPair(user.id, device);
    return { user, is_new: !existing, tokens };
  }

  // ── Token issuance / rotation ────────────────────────────────────────

  async issueTokenPair(userId: string, device: DeviceContext): Promise<TokenPair> {
    const refreshTtlDays = this.config.get<number>('jwt.refreshTtlDays')!;
    const expiresAt = new Date(Date.now() + refreshTtlDays * 86_400_000);
    const secret = generateRefreshSecret();
    const refreshTokenHash = await argon2.hash(secret);

    const row = await this.prisma.refreshToken.create({
      data: {
        userId,
        refreshTokenHash,
        deviceId: device.deviceId,
        platform: device.platform,
        userAgent: device.userAgent,
        expiresAt,
      },
    });

    const accessToken = await this.jwtService.signAsync({ sub: userId });
    const accessTtlSeconds = this.parseTtlSeconds(this.config.get<string>('jwt.accessTtl')!);

    return {
      access_token: accessToken,
      refresh_token: composeRefreshToken(row.id, secret),
      expires_in: accessTtlSeconds,
    };
  }

  async refresh(refreshToken: string, device: DeviceContext): Promise<TokenPair> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      throw new UnauthorizedException('Malformed refresh token.');
    }

    const row = await this.prisma.refreshToken.findUnique({ where: { id: parsed.tokenId } });
    if (!row) {
      throw new UnauthorizedException('Refresh token not recognized.');
    }

    const matches = await argon2.verify(row.refreshTokenHash, parsed.secret);
    if (!matches) {
      throw new UnauthorizedException('Refresh token not recognized.');
    }

    if (row.revokedAt) {
      // Reuse of an already-rotated/revoked token is a theft signal — nuke the whole session tree.
      await this.prisma.refreshToken.updateMany({
        where: { userId: row.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token has already been used. All sessions revoked.');
    }

    if (row.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired.');
    }

    const newTokens = await this.issueTokenPair(row.userId, device);
    const newParsed = parseRefreshToken(newTokens.refresh_token)!;
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date(), replacedByTokenId: newParsed.tokenId },
    });

    return newTokens;
  }

  async logout(refreshToken: string): Promise<void> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) return;
    await this.prisma.refreshToken.updateMany({
      where: { id: parsed.tokenId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private parseTtlSeconds(ttl: string): number {
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match) return 900;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[unit] ?? 1;
    return value * multiplier;
  }
}
