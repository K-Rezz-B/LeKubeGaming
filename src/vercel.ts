import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from './build-app.ts';
import { loadConfig } from './config.ts';
import { PgStore } from './repositories/pg-store.ts';

/**
 * Point d'entrée de la fonction Vercel : une instance Fastify par conteneur, réutilisée entre les requêtes.
 * Les fichiers statiques (public/) sont servis par le CDN de Vercel, pas par Fastify.
 */

const config = loadConfig();
if (!config.DATABASE_URL) throw new Error('DATABASE_URL manquante : la version en ligne a besoin de la base Postgres.');

const ready = buildApp(
  { config, store: new PgStore(config.DATABASE_URL), clock: () => new Date() },
  {
    serveStatic: false,
  },
).then(async (app) => {
  await app.ready();
  return app;
});

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await ready;
  app.server.emit('request', req, res);
}
