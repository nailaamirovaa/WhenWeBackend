export interface CursorPage<T> {
  data: T[];
  next_cursor: string | null;
}

export function encodeCursor(value: string | Date): string {
  const raw = value instanceof Date ? value.toISOString() : value;
  return Buffer.from(raw, 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): string | undefined {
  if (!cursor) return undefined;
  try {
    return Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    return undefined;
  }
}

export function buildPage<T extends { id: string }>(
  items: T[],
  limit: number,
  cursorField: (item: T) => string | Date,
): CursorPage<T> {
  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, limit) : items;
  const next_cursor = hasMore ? encodeCursor(cursorField(data[data.length - 1])) : null;
  return { data, next_cursor };
}
