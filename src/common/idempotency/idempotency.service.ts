import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';

const TTL_SECONDS = 60 * 60 * 24; // 24h

/**
 * Simple idempotency-key store: first writer for a key wins and its cached
 * response is replayed to subsequent requests bearing the same key.
 */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private key(scope: string, key: string): string {
    return `idempotency:${scope}:${key}`;
  }

  async getCached<T>(scope: string, key?: string): Promise<T | undefined> {
    if (!key) return undefined;
    const raw = await this.redis.get(this.key(scope, key));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  async store<T>(scope: string, key: string | undefined, value: T): Promise<void> {
    if (!key) return;
    await this.redis.set(this.key(scope, key), JSON.stringify(value), 'EX', TTL_SECONDS);
  }
}
