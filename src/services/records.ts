import { periodRange, type IsoDate } from '../domain/dates.ts';
import { computeRecords, type Records } from '../domain/records.ts';
import type { Repository, StoredScore, User } from '../repositories/store.ts';
import { requireMembership } from './groups.ts';

/** Tous les scores d'un groupe depuis le début, pour un de ses membres. */
export async function allGroupScores(
  store: Repository,
  groupId: number,
  user: User,
  today: IsoDate,
): Promise<StoredScore[]> {
  const group = await requireMembership(store, groupId, user);
  const { start, end } = periodRange('all', today);
  return store.listGroupScores(group.id, start, end);
}

export interface RecordsView {
  members: User[];
  perGame: Records;
}

export async function getRecords(store: Repository, groupId: number, user: User, today: IsoDate): Promise<RecordsView> {
  const scores = await allGroupScores(store, groupId, user, today);
  const members = await store.listMembers(groupId);
  return { members, perGame: computeRecords(members, scores) };
}
