import { randomBytes } from 'crypto';

export interface ParsedRefreshToken {
  tokenId: string;
  secret: string;
}

/** Refresh tokens are `${rowId}.${secret}` — the id is a cheap lookup key, the secret is hashed at rest. */
export function generateRefreshSecret(): string {
  return randomBytes(48).toString('base64url');
}

export function composeRefreshToken(tokenId: string, secret: string): string {
  return `${tokenId}.${secret}`;
}

export function parseRefreshToken(token: string): ParsedRefreshToken | undefined {
  const idx = token.indexOf('.');
  if (idx === -1) return undefined;
  return { tokenId: token.slice(0, idx), secret: token.slice(idx + 1) };
}
