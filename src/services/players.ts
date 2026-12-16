import { addDays, periodRange, type IsoDate } from '../domain/dates.ts';
import { notFound } from '../domain/errors.ts';
import { computeProfile, type Profile } from '../domain/profile.ts';
import { computeRecap, type Recap } from '../domain/recap.ts';
import type { Repository, User } from '../repositories/store.ts';
import { allGroupScores } from './records.ts';

export interface ProfileView extends Profile {
  members: User[];
}

export async function getProfile(
  store: Repository,
  groupId: number,
  user: User,
  playerId: number,
  today: IsoDate,
): Promise<ProfileView> {
  const scores = await allGroupScores(store, groupId, user, today);
  const members = await store.listMembers(groupId);
  const player = members.find((m) => m.id === playerId);
  if (!player) throw notFound('Joueur');
  return { ...computeProfile(player, members, scores, today), members };
}

export interface RecapView extends Recap {
  /** Lundi de la semaine précédente ; null avant la première partie du groupe. */
  previous: IsoDate | null;
  /** Lundi de la semaine suivante ; null quand elle est dans le futur. */
  next: IsoDate | null;
}

export async function getRecap(
  store: Repository,
  groupId: number,
  user: User,
  date: IsoDate | null,
  today: IsoDate,
): Promise<RecapView> {
  const scores = await allGroupScores(store, groupId, user, today);
  const members = await store.listMembers(groupId);
  const thisWeek = periodRange('week', today).start;
  const started = scores.some((s) => s.puzzleDate >= thisWeek);
  const recap = computeRecap(members, scores, date ?? (started ? today : addDays(thisWeek, -7)), today);
  const next = addDays(recap.start, 7);
  return {
    ...recap,
    previous: scores.some((s) => s.puzzleDate < recap.start) ? addDays(recap.start, -7) : null,
    next: next <= today ? next : null,
  };
}
