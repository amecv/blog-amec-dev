import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

export interface WorkerdTestHarness {
  mf: Miniflare;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  getBindings: () => Promise<{ DB: D1Database; MEDIA: R2Bucket }>;
  dispose: () => Promise<void>;
}

let cachedWorkerBundle: string | null = null;

async function getWorkerBundle(): Promise<string> {
  if (cachedWorkerBundle) return cachedWorkerBundle;

  const result = await build({
    entryPoints: [path.resolve(process.cwd(), 'src/index.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    conditions: ['workerd', 'worker', 'browser'],
  });

  cachedWorkerBundle = result.outputFiles[0].text;
  return cachedWorkerBundle;
}

async function applyMigrations(db: D1Database): Promise<void> {
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const entries = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of entries) {
    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
    // D1's exec() runs multi-statement SQL scripts; strip comments and split on ';'
    // so FTS5 virtual tables and ALTER TABLE statements run cleanly.
    const cleaned = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    const statements = cleaned
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await db.prepare(stmt).run();
    }
  }
}

export async function createWorkerdHarness(options?: {
  adminToken?: string;
  adminEnabled?: boolean;
  siteId?: string;
}): Promise<WorkerdTestHarness> {
  const script = await getWorkerBundle();
  const persistenceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'markdown-blog-workerd-'));

  const mf = new Miniflare({
    enableDevRegistry: false,
    resourcePersistencePath: persistenceDir,
    workers: [
      {
        config: {
          name: 'markdown-blog',
          compatibilityDate: '2026-01-01',
          manifest: {
            mainModule: 'index.js',
            modules: {
              'index.js': {
                type: 'esm',
                contents: script,
              },
            },
          },
          env: {
            DB: { type: 'd1', id: 'blog-db', name: 'blog-db' },
            MEDIA: { type: 'r2', name: 'blog-media' },
            ADMIN_TOKEN: { type: 'text', value: options?.adminToken ?? 'test-admin-secret' },
            ADMIN_ENABLED: {
              type: 'text',
              value: options?.adminEnabled === false ? 'false' : 'true',
            },
            SITE_ID: { type: 'text', value: options?.siteId ?? 'default' },
          },
        },
      },
    ],
  });

  const bindings = await mf.getBindings<{ DB: D1Database; MEDIA: R2Bucket }>('markdown-blog');
  await applyMigrations(bindings.DB);

  return {
    mf,
    fetch: async (input: string, init?: RequestInit) => {
      const url = input.startsWith('http') ? input : new URL(input, 'http://localhost').toString();
      if (!init?.body || typeof init.body === 'string' || init.body instanceof Uint8Array || init.body instanceof ArrayBuffer) {
        return (await mf.dispatchFetch(url, init as Parameters<Miniflare['dispatchFetch']>[1])) as unknown as Response;
      }
      // Serialize FormData / Blob / ReadableStream via Request so Content-Type boundary headers are preserved
      const req = new Request(url, init);
      const buf = await req.arrayBuffer();
      const headers: Record<string, string> = {};
      req.headers.forEach((value, key) => {
        headers[key] = value;
      });
      return (await mf.dispatchFetch(url, {
        method: req.method,
        headers,
        body: buf,
      } as Parameters<Miniflare['dispatchFetch']>[1])) as unknown as Response;
    },
    getBindings: () => mf.getBindings<{ DB: D1Database; MEDIA: R2Bucket }>('markdown-blog'),
    dispose: async () => {
      await mf.dispose();
      await fs.rm(persistenceDir, { recursive: true, force: true });
    },
  };
}
