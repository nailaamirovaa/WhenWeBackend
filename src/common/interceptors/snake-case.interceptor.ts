import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';

// JSON blob fields whose *contents* are opaque client/provider payloads —
// we snake_case the key itself but leave the nested object untouched.
const OPAQUE_KEYS = new Set(['props', 'template', 'raw_payload', 'details', 'payload']);

function toSnakeCase(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

function transform(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(transform);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value !== null && typeof value === 'object' && value.constructor === Object) {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      const snakeKey = toSnakeCase(key);
      result[snakeKey] = OPAQUE_KEYS.has(snakeKey) ? val : transform(val);
    }
    return result;
  }
  return value;
}

/** Converts every controller response body from camelCase to snake_case, recursively. */
@Injectable()
export class SnakeCaseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((body) => transform(body)));
  }
}
