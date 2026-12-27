import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app';
import { createDatabase } from './db/database';
import { LibraryRepository } from './db/repository';
import { MangaDexAdapter } from './sources/mangadex';
import { SuwayomiAdapter } from './sources/suwayomi';
import { SourceRegistry } from './sources/types';

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'manwha.db');
const db = createDatabase(dbPath);
const repository = new LibraryRepository(db);

const registry = new SourceRegistry();
registry.register(new MangaDexAdapter());

const suwayomiUrl = process.env.SUWAYOMI_URL?.trim();
if (suwayomiUrl) {
  registry.register(
    new SuwayomiAdapter(suwayomiUrl, fetch, process.env.SUWAYOMI_AUTH),
  );
}

const app = createApp({ repository, registry });

if (process.env.NODE_ENV === 'production') {
  const staticMiddleware = serveStatic({ root: './dist/client' });
  const indexFallback = serveStatic({
    root: './dist/client',
    path: 'index.html',
  });

  app.use('*', async (c, next) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return next();
    }
    return staticMiddleware(c, next);
  });

  app.get('*', async (c, next) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return next();
    }
    return indexFallback(c, next);
  });
}

const port = Number(process.env.PORT ?? 3001);
const hostname = process.env.HOST?.trim() || '0.0.0.0';

serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  (info) => {
    console.log(`Koma server listening on http://${hostname}:${info.port}`);
  },
);
