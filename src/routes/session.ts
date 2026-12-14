import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { GAME_IDS, GAMES } from '../domain/games.ts';
import {
  createLoginLink,
  hashToken,
  redeemLoginLink,
  registerUser,
  renameUser,
  SESSION_COOKIE,
} from '../services/auth.ts';
import {
  clearSessionCookie,
  currentUser,
  groupDto,
  scoreDto,
  setSessionCookie,
  today,
  TokenSchema,
  type Deps,
} from './context.ts';

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]*$/u;

const SessionBody = z.object({
  name: z
    .string({ error: 'Choisis un pseudo.' })
    .trim()
    .min(2, { error: 'Le pseudo doit faire au moins 2 caractères.' })
    .max(24, { error: 'Le pseudo doit faire au plus 24 caractères.' })
    .regex(NAME_RE, { error: "Le pseudo ne peut contenir que des lettres, chiffres, espaces et . _ ' -" }),
});

const LoginBody = z.object({ token: TokenSchema });

const MY_SCORES_LIMIT = 30;

export function registerSessionRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/games', async () => ({
    games: GAME_IDS.map((id) => {
      const g = GAMES[id];
      return { id, name: g.name, emoji: g.emoji, url: g.url, scoring: g.scoring };
    }),
  }));

  app.post('/api/session', async (request, reply) => {
    const { name } = SessionBody.parse(request.body);
    const { user, token } = await registerUser(deps.store, name, deps.clock());
    request.log.info({ userId: user.id }, 'joueur créé');
    setSessionCookie(request, reply, token);
    return reply.status(201).send({ user });
  });

  app.get('/api/me', async (request) => {
    const user = await currentUser(deps, request);
    return {
      user,
      groups: (await deps.store.listGroupsOf(user.id)).map((g) => groupDto(g, user)),
      today: today(deps),
    };
  });

  app.patch('/api/me', async (request) => {
    const user = await currentUser(deps, request);
    const { name } = SessionBody.parse(request.body);
    const renamed = await renameUser(deps.store, user, name);
    request.log.info({ userId: user.id }, 'joueur renommé');
    return { user: renamed };
  });

  app.get('/api/me/scores', async (request) => {
    const user = await currentUser(deps, request);
    return { scores: (await deps.store.listUserScores(user.id, MY_SCORES_LIMIT)).map(scoreDto) };
  });

  app.post('/api/me/login-links', async (request, reply) => {
    const user = await currentUser(deps, request);
    const link = await createLoginLink(deps.store, user.id, deps.clock());
    return reply.status(201).send(link);
  });

  app.post('/api/login', async (request, reply) => {
    const { token: linkToken } = LoginBody.parse(request.body);
    const { user, token } = await redeemLoginLink(deps.store, linkToken, deps.clock());
    request.log.info({ userId: user.id }, 'connexion par lien');
    setSessionCookie(request, reply, token);
    return { user };
  });

  app.post('/api/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await deps.store.deleteSession(hashToken(token));
    clearSessionCookie(reply);
    return reply.status(204).send();
  });
}
