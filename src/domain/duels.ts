import type { GameId } from './games.ts';
import type { PlayerRef, ScoreEntry } from './leaderboard.ts';
import { compareResults } from './records.ts';

export interface DuelTally {
  wins: number;
  losses: number;
  ties: number;
}

export interface Duel extends DuelTally {
  opponent: PlayerRef;
  /** Seulement les jeux joués le même jour par les deux. */
  perGame: Partial<Record<GameId, DuelTally>>;
}

const keyOf = (s: ScoreEntry): string => `${s.game}|${s.puzzleDate}`;

/** Face-à-face vu par `playerId` : un point par jeu et par jour où les deux ont joué, une absence ne compte pas. */
export function computeDuel(playerId: number, opponent: PlayerRef, scores: ScoreEntry[]): Duel {
  const theirs = new Map(scores.filter((s) => s.userId === opponent.id).map((s) => [keyOf(s), s]));
  const duel: Duel = { opponent, wins: 0, losses: 0, ties: 0, perGame: {} };
  for (const mine of scores) {
    const other = mine.userId === playerId ? theirs.get(keyOf(mine)) : undefined;
    if (!other) continue;
    const diff = compareResults(mine, other);
    const outcome = diff > 0 ? 'wins' : diff < 0 ? 'losses' : 'ties';
    const tally = (duel.perGame[mine.game] ??= { wins: 0, losses: 0, ties: 0 });
    tally[outcome] += 1;
    duel[outcome] += 1;
  }
  return duel;
}

/** Nombre de jeux disputés, pour proposer d'abord l'adversaire le plus rencontré. */
export const duelSize = (duel: DuelTally): number => duel.wins + duel.losses + duel.ties;
