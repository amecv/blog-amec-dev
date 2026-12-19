import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Env } from '../../src/types';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');
const MIGRATION_SQL_LIST = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'));

type SqlParam = string | number | bigint | Uint8Array | null;

function normalizeParams(args: unknown[]): SqlParam[] {
  return args.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return v;
    if (v instanceof Uint8Array) return v;
    return String(v);
  });
}

class MockD1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly params: SqlParam[] = []
  ) {}

  bind(...args: unknown[]): MockD1PreparedStatement {
    return new MockD1PreparedStatement(this.db, this.sql, normalizeParams(args));
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) {
      return (row[colName] ?? null) as T | null;
    }
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{
    results: T[];
    success: true;
    meta: { duration: number; changes: number; last_row_id: number };
  }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.params) as Record<string, unknown>[];
    return {
      results: rows.map((r) => ({ ...r }) as T),
      success: true,
      meta: { duration: 0, changes: 0, last_row_id: 0 },
    };
  }

  async run(): Promise<{
    results: unknown[];
    success: true;
    meta: { duration: number; changes: number; last_row_id: number };
  }> {
    const stmt = this.db.prepare(this.sql);
    const info = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: {
        duration: 0,
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
      },
    };
  }
}

export class MockD1Database {
  readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const sql of MIGRATION_SQL_LIST) {
      this.sqlite.exec(sql);
    }
  }

  prepare(sql: string): MockD1PreparedStatement {
    return new MockD1PreparedStatement(this.sqlite, sql);
  }

  async batch(statements: MockD1PreparedStatement[]): Promise<unknown[]> {
    this.sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec('COMMIT');
      return results;
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }
}

interface StoredObject {
  bytes: Uint8Array;
  httpMetadata?: R2HTTPMetadata;
}

export class MockR2Bucket {
  readonly objects = new Map<string, StoredObject>();

  async put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null | Blob,
    options?: R2PutOptions
  ): Promise<R2Object | null> {
    let bytes: Uint8Array;
    if (value === null) {
      bytes = new Uint8Array(0);
    } else if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else if (value instanceof Blob) {
      bytes = new Uint8Array(await value.arrayBuffer());
    } else {
      const reader = value.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        chunks.push(chunk);
        total += chunk.byteLength;
      }
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        bytes.set(c, offset);
        offset += c.byteLength;
      }
    }

    this.objects.set(key, {
      bytes,
      httpMetadata: options?.httpMetadata as R2HTTPMetadata | undefined,
    });

    return { key, size: bytes.byteLength } as unknown as R2Object;
  }

  async get(key: string): Promise<R2ObjectBody | null> {
    const item = this.objects.get(key);
    if (!item) return null;
    const bytes = item.bytes;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    return {
      key,
      size: bytes.byteLength,
      httpMetadata: item.httpMetadata ?? {},
      body,
      async arrayBuffer() {
        return bytes.slice().buffer;
      },
      async text() {
        return new TextDecoder().decode(bytes);
      },
    } as unknown as R2ObjectBody;
  }

  async head(key: string): Promise<R2Object | null> {
    const item = this.objects.get(key);
    if (!item) return null;
    return {
      key,
      size: item.bytes.byteLength,
      httpMetadata: item.httpMetadata ?? {},
    } as unknown as R2Object;
  }

  async delete(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      this.objects.delete(k);
    }
  }
}

export function createTestEnv(overrides: Partial<Env> = {}): {
  env: Env;
  db: MockD1Database;
  media: MockR2Bucket;
} {
  const db = new MockD1Database();
  const media = new MockR2Bucket();
  const env: Env = {
    DB: db as unknown as D1Database,
    MEDIA: media as unknown as R2Bucket,
    ADMIN_TOKEN: 'test-admin-secret',
    ADMIN_ENABLED: 'true',
    SITE_ID: 'default',
    ...overrides,
  };
  return { env, db, media };
}
