import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isIsoDate, PERIODS } from '../domain/dates.ts';
import { notFound } from '../domain/errors.ts';
import { createGroup, getLeaderboard, joinByInvite, regenerateInvite } from '../services/groups.ts';
import { getProfile, getRecap } from '../services/players.ts';
import { getRecords } from '../services/records.ts';
import { currentUser, groupDto, IdParams, InviteCodeSchema, today, type Deps } from './context.ts';

const GroupBody = z.object({
  name: z
    .string({ error: 'Donne un nom au groupe.' })
    .trim()
    .min(1, { error: 'Donne un nom au groupe.' })
    .max(40, { error: 'Le nom du groupe doit faire au plus 40 caractères.' }),
});

const LeaderboardQuery = z.object({
  period: z.enum(PERIODS).default('day'),
  date: z.string().refine(isIsoDate, { error: 'Date attendue au format AAAA-MM-JJ.' }).optional(),
});

const PlayerParams = IdParams.extend({ playerId: z.coerce.number().int().positive() });

const RecapQuery = LeaderboardQuery.pick({ date: true });

const InviteParams = z.object({ code: InviteCodeSchema });

export function registerGroupRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/api/groups', async (request, reply) => {
    const user = await currentUser(deps, request);
    const { name } = GroupBody.parse(request.body);
    const group = await createGroup(deps.store, user, name, deps.clock());
    request.log.info({ userId: user.id, groupId: group.id }, 'groupe créé');
    return reply.status(201).send({ group: groupDto(group, user) });
  });

  app.get('/api/groups/:id/leaderboard', async (request) => {
    const user = await currentUser(deps, request);
    const { id } = IdParams.parse(request.params);
    const { period, date } = LeaderboardQuery.parse(request.query);
    const day = today(deps);
    return getLeaderboard(deps.store, id, user, period, date ?? day, day);
  });

  /** Meilleur résultat de chaque membre dans chaque jeu, depuis le début. */
  app.get('/api/groups/:id/records', async (request) => {
    const user = await currentUser(deps, request);
    const { id } = IdParams.parse(request.params);
    return getRecords(deps.store, id, user, today(deps));
  });

  /** Fiche d'un membre : courbe, série, badges, jeux, face-à-face. */
  app.get('/api/groups/:id/players/:playerId', async (request) => {
    const user = await currentUser(deps, request);
    const { id, playerId } = PlayerParams.parse(request.params);
    return getProfile(deps.store, id, user, playerId, today(deps));
  });

  /** Récap d'une semaine ; sans date, la semaine en cours, ou la précédente si rien n'y est encore joué. */
  app.get('/api/groups/:id/recap', async (request) => {
    const user = await currentUser(deps, request);
    const { id } = IdParams.parse(request.params);
    const { date } = RecapQuery.parse(request.query);
    return getRecap(deps.store, id, user, date ?? null, today(deps));
  });

  app.post('/api/groups/:id/invite', async (request) => {
    const user = await currentUser(deps, request);
    const { id } = IdParams.parse(request.params);
    const group = await regenerateInvite(deps.store, id, user);
    request.log.info({ userId: user.id, groupId: group.id }, 'lien d’invitation régénéré');
    return { group: groupDto(group, user) };
  });

  /** Public : aperçu du groupe avant de le rejoindre. */
  app.get('/api/invites/:code', async (request) => {
    const { code } = InviteParams.parse(request.params);
    const group = await deps.store.findGroupByInvite(code);
    if (!group) throw notFound('Lien d’invitation');
    return { group: { name: group.name, memberCount: group.memberCount } };
  });

  app.post('/api/invites/:code/join', async (request) => {
    const user = await currentUser(deps, request);
    const { code } = InviteParams.parse(request.params);
    const group = await joinByInvite(deps.store, code, user, deps.clock());
    request.log.info({ userId: user.id, groupId: group.id }, 'groupe rejoint');
    return { group: groupDto(group, user) };
  });
}
