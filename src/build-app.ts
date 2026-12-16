import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './domain/errors.ts';
import { registerGroupRoutes } from './routes/groups.ts';
import { registerScoreRoutes } from './routes/scores.ts';
import { registerSessionRoutes } from './routes/session.ts';
import type { Deps } from './routes/context.ts';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

/** Pages de l'application monopage : toutes servent index.html. */
const SPA_ROUTES = [
  '/join/:code',
  '/login/:token',
  '/g/:id',
  '/g/:id/records',
  '/g/:id/semaine',
  '/g/:id/joueur/:playerId',
];

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; " +
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  // Les URL /login/<jeton> et /join/<code> ne doivent pas fuiter vers les sites des jeux.
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

/** Masque les jetons présents dans le chemin avant de journaliser l'URL. */
export function redactUrl(url: string): string {
  return url.replace(/^\/(login|join|api\/invites)\/[^/?#]+/, '/$1/[masqué]');
}

interface ErrorBody {
  error: { code: string; message: string };
}

function errorBody(code: string, message: string): ErrorBody {
  return { error: { code, message } };
}

function httpStatusOf(err: unknown): number | null {
  if (typeof err === 'object' && err !== null && 'statusCode' in err && typeof err.statusCode === 'number') {
    return err.statusCode;
  }
  return null;
}

export interface BuildOptions {
  /** false sur Vercel : le CDN sert déjà public/ et renvoie les pages de l’application vers index.html. */
  serveStatic?: boolean;
}

export async function buildApp(deps: Deps, { serveStatic = true }: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: deps.config.TRUST_PROXY,
    bodyLimit: 16 * 1024,
    requestTimeout: 15_000,
    connectionTimeout: 30_000,
    logger: {
      level: deps.config.LOG_LEVEL,
      redact: ['req.headers.cookie', 'res.headers["set-cookie"]'],
      serializers: {
        req: (req) => ({ method: req.method, url: redactUrl(req.url ?? ''), remoteAddress: req.ip }),
      },
    },
  });

  await app.register(cookie);

  if (serveStatic) {
    // Chargé seulement ici : sur Vercel, le CDN sert les fichiers et ce module (CommonJS qui charge de l’ESM) ne démarre pas.
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: PUBLIC_DIR, index: 'index.html' });
    if (!existsSync(join(PUBLIC_DIR, 'js', 'main.js'))) {
      app.log.warn('front non compilé : lancer « npm run build » avant de servir l’interface');
    }
  }

  app.addHook('onSend', async (_request, reply) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) reply.header(name, value);
  });

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send(errorBody(err.code, err.message));
    }
    if (err instanceof ZodError) {
      const message = err.issues[0]?.message ?? 'Requête invalide.';
      return reply.status(400).send(errorBody('invalid_request', message));
    }
    const status = httpStatusOf(err);
    if (status !== null && status >= 400 && status < 500) {
      return reply.status(status).send(errorBody('bad_request', 'Requête invalide.'));
    }
    request.log.error({ err }, 'erreur inattendue');
    return reply.status(500).send(errorBody('internal', 'Erreur interne, réessaie dans un instant.'));
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.status(404).send(errorBody('not_found', 'Route inconnue.'));
    }
    return reply.status(404).type('text/plain; charset=utf-8').send('Page introuvable');
  });

  app.get('/health', async (request, reply) => {
    let ok = false;
    try {
      ok = await deps.store.ping();
    } catch (err) {
      request.log.error({ err }, 'base de données injoignable');
    }
    return reply.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'database_unavailable' });
  });

  if (serveStatic) {
    for (const route of SPA_ROUTES) {
      app.get(route, (_request, reply) => reply.sendFile('index.html'));
    }
  }

  registerSessionRoutes(app, deps);
  registerGroupRoutes(app, deps);
  registerScoreRoutes(app, deps);

  return app;
}
