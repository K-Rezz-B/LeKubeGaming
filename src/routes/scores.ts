import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, notFound } from '../domain/errors.ts';
import { BADGES, newBadges } from '../domain/badges.ts';
import { brokenRecords } from '../domain/records.ts';
import { allGroupScores } from '../services/records.ts';
import { analyzeShares, submitShares } from '../services/scores.ts';
import { analyzedDto, currentUser, IdParams, scoreDto, today, type Deps } from './context.ts';

const ShareBody = z.object({
  text: z
    .string({ error: 'Colle le texte de partage d’un jeu.' })
    .trim()
    .min(1, { error: 'Colle le texte de partage d’un jeu.' })
    .max(5000, { error: 'Texte trop long (5 000 caractères max).' }),
});

const SubmitBody = ShareBody.extend({
  /** Groupe ouvert à l'écran, pour annoncer les records battus et les badges gagnés (le score, lui, compte dans tous les groupes). */
  groupId: z.number().int().positive().optional(),
});

const nothingRecognized = (): AppError =>
  new AppError(
    422,
    'unrecognized',
    'Aucun résultat reconnu. Colle le texte du bouton « Partager » d’Extraplot, Flagle, Globle, Fermi, Roadle, DailyGeo Pays, Bordivide, Flagments, Travle ou Tradle.',
  );

export function registerScoreRoutes(app: FastifyInstance, deps: Deps): void {
  /** Aperçu sans écriture : ce qui serait enregistré, avec les points. */
  app.post('/api/scores/preview', async (request) => {
    const user = await currentUser(deps, request);
    const { text } = ShareBody.parse(request.body);
    const items = await analyzeShares(deps.store, user.id, text, today(deps));
    if (items.length === 0) throw nothingRecognized();
    return { items: items.map(analyzedDto) };
  });

  app.post('/api/scores', async (request, reply) => {
    const user = await currentUser(deps, request);
    const { text, groupId } = SubmitBody.parse(request.body);
    // Lu avant l'écriture : records et badges se comparent à l'état d'avant.
    const before = groupId === undefined ? [] : await allGroupScores(deps.store, groupId, user, today(deps));
    const { created, rejected } = await submitShares(deps.store, user.id, text, today(deps), deps.clock());
    const badges = groupId === undefined ? [] : newBadges(user.id, before, created, today(deps));
    if (created.length === 0 && rejected.length === 0) throw nothingRecognized();
    request.log.info(
      { userId: user.id, created: created.map((s) => s.game), rejected: rejected.length },
      'résultats postés',
    );
    return reply.status(created.length > 0 ? 201 : 200).send({
      created: created.map(scoreDto),
      rejected: rejected.map(analyzedDto),
      records: brokenRecords(user.id, before, created),
      badges: BADGES.filter((b) => badges.includes(b.id)).map(({ id, name }) => ({ id, name })),
    });
  });

  app.delete('/api/scores/:id', async (request, reply) => {
    const user = await currentUser(deps, request);
    const { id } = IdParams.parse(request.params);
    if (!(await deps.store.deleteScore(id, user.id))) throw notFound('Résultat');
    request.log.info({ userId: user.id, scoreId: id }, 'résultat supprimé');
    return reply.status(204).send();
  });
}
