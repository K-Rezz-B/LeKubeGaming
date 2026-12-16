import type { IsoDate } from './dates.ts';
import { pointsFor, type GameId } from './games.ts';
import type { ScoreEntry } from './leaderboard.ts';

/** En dessous de deux joueurs, il n'y a personne à battre. */
const MIN_PLAYERS = 2;

/** Total de points de chaque joueur. */
export function totalsByPlayer(scores: ScoreEntry[]): Map<number, number> {
  const totals = new Map<number, number>();
  for (const s of scores) {
    totals.set(s.userId, (totals.get(s.userId) ?? 0) + pointsFor(s.game, s.value, s.details));
  }
  return totals;
}

/** Joueurs en tête (ex aequo compris) ; vide si moins de deux joueurs. */
export function winnersOf(scores: ScoreEntry[]): Set<number> {
  const totals = totalsByPlayer(scores);
  if (totals.size < MIN_PLAYERS) return new Set();
  const top = Math.max(...totals.values());
  return new Set([...totals].filter(([, total]) => total === top).map(([userId]) => userId));
}

/** Regroupe par clé, clés triées (une date ISO se trie comme du texte). */
export function groupSorted<T>(items: T[], keyOf: (item: T) => IsoDate): [IsoDate, T[]][] {
  const groups = new Map<IsoDate, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].sort(([a], [b]) => (a < b ? -1 : 1));
}

export function ofGame<T extends ScoreEntry>(scores: T[], game: GameId): T[] {
  return scores.filter((s) => s.game === game);
}
