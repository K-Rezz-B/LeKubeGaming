import type { IsoDate } from './dates.ts';
import { GAME_IDS, pointsFor, type GameId } from './games.ts';
import { assignRanks, isBetter, type PlayerRef, type ScoreEntry } from './leaderboard.ts';

/** Score horodaté : à résultat égal, le premier à l'avoir fait passe devant. */
export interface RecordEntry extends ScoreEntry {
  submittedAt: string;
}

export interface RecordRow {
  /** Ex aequo = même rang, le suivant saute (1, 1, 3). */
  rank: number;
  player: PlayerRef;
  display: string;
  points: number;
  date: IsoDate;
}

export type Records = Record<GameId, RecordRow[]>;

/** Positif si `a` bat `b` : les points du jeu d'abord, puis la métrique brute. 0 = égalité. */
export function compareResults(a: ScoreEntry, b: ScoreEntry): number {
  const points = pointsFor(a.game, a.value, a.details) - pointsFor(b.game, b.value, b.details);
  if (points !== 0) return points;
  if (isBetter(a.game, a.value, b.value)) return 1;
  return isBetter(a.game, b.value, a.value) ? -1 : 0;
}

const isEarlier = (a: RecordEntry, b: RecordEntry): boolean =>
  a.puzzleDate === b.puzzleDate ? a.submittedAt < b.submittedAt : a.puzzleDate < b.puzzleDate;

/** Ordre d'affichage : le meilleur d'abord, le plus ancien à égalité. */
function precedes(a: RecordEntry, b: RecordEntry): boolean {
  const diff = compareResults(a, b);
  return diff > 0 || (diff === 0 && isEarlier(a, b));
}

export function bestOf(scores: RecordEntry[]): RecordEntry | null {
  return scores.reduce<RecordEntry | null>((best, s) => (best === null || precedes(s, best) ? s : best), null);
}

/** Meilleur résultat de chaque joueur dans chaque jeu. Fonction pure. */
export function computeRecords(members: PlayerRef[], scores: RecordEntry[]): Records {
  return Object.fromEntries(
    GAME_IDS.map((game) => {
      const ofGame = scores.filter((s) => s.game === game);
      const bests = members
        .flatMap((player) => {
          const best = bestOf(ofGame.filter((s) => s.userId === player.id));
          return best ? [{ player, best }] : [];
        })
        .sort((a, b) => (precedes(a.best, b.best) ? -1 : precedes(b.best, a.best) ? 1 : 0));
      const ranks = assignRanks(bests, (a, b) => compareResults(a.best, b.best) === 0);
      const rows: RecordRow[] = bests.map(({ player, best }, i) => ({
        rank: ranks[i] ?? i + 1,
        player,
        display: best.display,
        points: pointsFor(game, best.value, best.details),
        date: best.puzzleDate,
      }));
      return [game, rows];
    }),
  ) as Records;
}

export interface BrokenRecord {
  game: GameId;
  /** `group` : le meilleur du groupe est battu (donc le sien aussi) ; `personal` : seulement le sien. */
  scope: 'group' | 'personal';
}

/**
 * Records battus par les résultats que `userId` vient d'enregistrer, comparés aux scores du groupe d'avant.
 * Ni une égalité, ni la première partie du joueur à un jeu ne comptent.
 */
export function brokenRecords(userId: number, before: RecordEntry[], created: RecordEntry[]): BrokenRecord[] {
  return GAME_IDS.flatMap((game): BrokenRecord[] => {
    const best = bestOf(created.filter((s) => s.game === game));
    const previous = before.filter((s) => s.game === game);
    const mine = bestOf(previous.filter((s) => s.userId === userId));
    const group = bestOf(previous);
    if (!best || !mine || !group || compareResults(best, mine) <= 0) return [];
    return [{ game, scope: compareResults(best, group) > 0 ? 'group' : 'personal' }];
  });
}
