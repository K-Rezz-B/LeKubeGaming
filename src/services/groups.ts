import { periodRange, shiftPeriod, type IsoDate, type Period } from '../domain/dates.ts';
import { forbidden, notFound } from '../domain/errors.ts';
import { computeStandings, type Standings } from '../domain/leaderboard.ts';
import { computeStreak } from '../domain/streaks.ts';
import { UniqueViolation, type Group, type PlayDate, type Repository, type User } from '../repositories/store.ts';
import { newInviteCode } from './auth.ts';

const MAX_CODE_ATTEMPTS = 5;

/** Réessaie en cas (très improbable) de collision du code d'invitation. */
async function withFreshCode<T>(fn: (code: string) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(newInviteCode());
    } catch (err) {
      if (!(err instanceof UniqueViolation) || attempt >= MAX_CODE_ATTEMPTS) throw err;
    }
  }
}

export function createGroup(store: Repository, owner: User, name: string, now: Date): Promise<Group> {
  return withFreshCode((code) => store.createGroup(name, owner.id, code, now.toISOString()));
}

export async function requireMembership(store: Repository, groupId: number, user: User): Promise<Group> {
  const group = await store.findGroupForMember(groupId, user.id);
  if (!group) throw notFound('Groupe');
  return group;
}

export async function regenerateInvite(store: Repository, groupId: number, user: User): Promise<Group> {
  const group = await requireMembership(store, groupId, user);
  if (group.ownerId !== user.id) throw forbidden('Seul le créateur du groupe peut changer le lien d’invitation.');
  const inviteCode = await withFreshCode(async (code) => {
    await store.setInviteCode(group.id, code);
    return code;
  });
  return { ...group, inviteCode };
}

export async function joinByInvite(store: Repository, inviteCode: string, user: User, now: Date): Promise<Group> {
  const group = await store.findGroupByInvite(inviteCode);
  if (!group) throw notFound('Lien d’invitation');
  await store.addMember(group.id, user.id, now.toISOString());
  return requireMembership(store, group.id, user);
}

export interface LeaderboardView extends Standings {
  period: Period;
  anchor: IsoDate;
  start: IsoDate | null;
  end: IsoDate | null;
  previous: IsoDate | null;
  /** null quand la période suivante est entièrement dans le futur. */
  next: IsoDate | null;
  members: User[];
  /** Série en cours de chaque joueur (absente à zéro), la même quelle que soit la période affichée. */
  streaks: Record<number, number>;
}

/** Séries en cours, par identifiant de joueur. */
function currentStreaks(playDates: PlayDate[], today: IsoDate): Record<number, number> {
  const byUser = Map.groupBy(playDates, (d) => d.userId);
  return Object.fromEntries(
    [...byUser].flatMap(([userId, days]) => {
      const { current } = computeStreak(
        days.map((d) => d.puzzleDate),
        today,
      );
      return current > 0 ? [[userId, current]] : [];
    }),
  );
}

export async function getLeaderboard(
  store: Repository,
  groupId: number,
  user: User,
  period: Period,
  anchor: IsoDate,
  today: IsoDate,
): Promise<LeaderboardView> {
  const group = await requireMembership(store, groupId, user);
  const { start, end } = periodRange(period, anchor);
  const [members, scores, playDates] = await Promise.all([
    store.listMembers(group.id),
    store.listGroupScores(group.id, start, end),
    store.listPlayDates(group.id),
  ]);
  const next = shiftPeriod(period, anchor, 1);
  return {
    ...computeStandings(members, scores),
    period,
    anchor,
    start: period === 'all' ? null : start,
    end: period === 'all' ? null : end,
    previous: shiftPeriod(period, anchor, -1),
    next: next !== null && periodRange(period, next).start <= today ? next : null,
    members,
    streaks: currentStreaks(playDates, today),
  };
}
