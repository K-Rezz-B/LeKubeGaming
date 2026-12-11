import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { todayIn, type IsoDate } from '../domain/dates.ts';
import { GAMES } from '../domain/games.ts';
import type { Group, Repository, StoredScore, User } from '../repositories/store.ts';
import { requireUser, SESSION_COOKIE, SESSION_MAX_AGE_S } from '../services/auth.ts';
import type { AnalyzedItem } from '../services/scores.ts';

/** Dépendances injectées dans les routes (remplacées dans les tests). */
export interface Deps {
  config: Config;
  store: Repository;
  clock: () => Date;
}

export const today = (deps: Deps): IsoDate => todayIn(deps.config.APP_TIMEZONE, deps.clock());

export function currentUser(deps: Deps, request: FastifyRequest): Promise<User> {
  return requireUser(deps.store, request.cookies[SESSION_COOKIE]);
}

export function setSessionCookie(request: FastifyRequest, reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.protocol === 'https',
    maxAge: SESSION_MAX_AGE_S,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

// ── Schémas d'entrée partagés ───────────────────────────────────────────

export const IdParams = z.object({ id: z.coerce.number().int().positive() });

export const TokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/, { error: 'Lien invalide.' });

export const InviteCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{6,32}$/, { error: 'Lien d’invitation invalide.' });

// ── DTO de sortie ───────────────────────────────────────────────────────

export const groupDto = (group: Group, user: User) => ({
  id: group.id,
  name: group.name,
  inviteCode: group.inviteCode,
  memberCount: group.memberCount,
  isOwner: group.ownerId === user.id,
});

export const scoreDto = (s: StoredScore) => ({
  id: s.id,
  game: s.game,
  puzzleDate: s.puzzleDate,
  puzzleLabel: s.puzzleLabel,
  display: s.display,
  points: GAMES[s.game].points(s.value, s.details),
  details: s.details,
  submittedAt: s.submittedAt,
});

export const analyzedDto = (item: AnalyzedItem) => ({
  game: item.game,
  puzzleDate: item.puzzleDate,
  puzzleLabel: item.puzzleLabel,
  display: item.display,
  points: item.points,
  error: item.error,
});
