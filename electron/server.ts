import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import app, { buildCompanyBackupPayload, runAutoMonthlyBackups } from '../worker/index';
import { ensureAuthSchema } from '../worker/auth';
import { createLocalD1Database } from './d1-sqljs';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function serveStaticAsset(webRoot: string, reqUrl: string): Response {
  const url = new URL(reqUrl);
  const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  let filePath = path.join(webRoot, relPath || 'index.html');

  if (!filePath.startsWith(webRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(webRoot, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const body = fs.readFileSync(filePath);
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': contentType },
  });
}

export async function startLocalServer(opts: {
  dbPath: string;
  schemaPath: string;
  webRoot: string;
  wasmPath?: string;
  backupDir?: string;
}): Promise<{ port: number; close: () => Promise<void> }> {
  const schemaSql = fs.readFileSync(opts.schemaPath, 'utf-8');
  const db = await createLocalD1Database(opts.dbPath, schemaSql, opts.wasmPath);

  const env = {
    DB: db,
    SKIP_SEED: '1',
    ASSETS: {
      fetch: async (input: RequestInfo | URL) => {
        const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        return serveStaticAsset(opts.webRoot, reqUrl);
      },
    } as Fetcher,
  };

  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const url = `http://${host}${req.url || '/'}`;

      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const bodyBuffer = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else if (v !== undefined) {
          headers.set(k, v);
        }
      }

      const method = req.method || 'GET';
      const request = new Request(url, {
        method,
        headers,
        body: method !== 'GET' && method !== 'HEAD' ? bodyBuffer : undefined,
      });

      const response = await app.fetch(request, env);
      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const arrayBuf = await response.arrayBuffer();
      res.end(Buffer.from(arrayBuf));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal server error' }));
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  const runDesktopMonthlyBackup = async () => {
    try {
      await ensureAuthSchema(db, true);
      if (opts.backupDir) {
        const month = new Date().toISOString().slice(0, 7);
        fs.mkdirSync(opts.backupDir, { recursive: true });
        const { results: companies } = await db.prepare('SELECT id, name FROM companies').all<{ id: number; name: string }>();
        for (const comp of companies) {
          const safeName = comp.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || `company_${comp.id}`;
          const filePath = path.join(opts.backupDir, `DAVLABS-Backup-${safeName}-${month}.json`);
          if (!fs.existsSync(filePath)) {
            const payload = await buildCompanyBackupPayload(db, comp.id, comp.name);
            fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
          }
        }
      }
      await runAutoMonthlyBackups(db, {
        RESEND_API_KEY: process.env.RESEND_API_KEY,
        BACKUP_FROM_EMAIL: process.env.BACKUP_FROM_EMAIL,
      });
    } catch {
      // ignore offline or background backup errors
    }
  };

  const initialTimer = setTimeout(() => {
    void runDesktopMonthlyBackup();
  }, 5000);
  const intervalTimer = setInterval(() => {
    void runDesktopMonthlyBackup();
  }, 6 * 60 * 60 * 1000);

  return {
    port,
    close: () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// Auto-start when invoked directly (e.g. from Electron main process or CLI test)
if (typeof process !== 'undefined' && process.env.DAVLABS_LOCAL_START === '1') {
  startLocalServer({
    dbPath: process.env.DAVLABS_DB_PATH || path.join(process.cwd(), 'davlabs-cms.sqlite'),
    schemaPath: process.env.DAVLABS_SCHEMA_PATH || path.join(__dirname, '0001_init.sql'),
    webRoot: process.env.DAVLABS_WEB_ROOT || path.join(__dirname, 'web'),
    wasmPath: process.env.DAVLABS_WASM_PATH || path.join(__dirname, 'sql-wasm.wasm'),
  }).then(({ port }) => {
    console.log(`DAVLABS_READY:${port}`);
  });
}

