import { GAME_IDS, GAMES, pointsFor, type Details, type GameId } from './games.ts';
import type { IsoDate } from './dates.ts';

export interface PlayerRef {
  id: number;
  name: string;
}

export interface ScoreEntry {
  userId: number;
  game: GameId;
  puzzleDate: IsoDate;
  value: number;
  display: string;
  details: Details;
}

export interface GameCell {
  points: number;
  count: number;
  /** Résultat affiché, renseigné seulement s'il n'y a qu'une partie (vue « jour »). */
  display: string | null;
}

export interface OverallRow {
  /** null = aucune partie sur la période. */
  rank: number | null;
  player: PlayerRef;
  total: number;
  played: number;
  byGame: Partial<Record<GameId, GameCell>>;
}

export interface GameRow {
  rank: number;
  player: PlayerRef;
  points: number;
  count: number;
  average: number;
  /** Meilleur résultat brut de la période (ex. « 2/6 »). */
  best: string;
}

export interface Standings {
  overall: OverallRow[];
  perGame: Record<GameId, GameRow[]>;
}

interface Accumulator {
  points: number;
  count: number;
  bestValue: number;
  bestDisplay: string;
}

export function isBetter(game: GameId, a: number, b: number): boolean {
  return GAMES[game].better === 'higher' ? a > b : a < b;
}

/** Classement « compétition » : ex aequo = même rang, le suivant saute (1, 1, 3). */
export function assignRanks<T>(sorted: T[], sameRank: (a: T, b: T) => boolean): number[] {
  const ranks: number[] = [];
  sorted.forEach((item, i) => {
    const prev = sorted[i - 1];
    const prevRank = ranks[i - 1];
    ranks.push(prev !== undefined && prevRank !== undefined && sameRank(prev, item) ? prevRank : i + 1);
  });
  return ranks;
}

/** Agrège les scores d'une période en classement général + classement par jeu. Fonction pure. */
export function computeStandings(members: PlayerRef[], scores: ScoreEntry[]): Standings {
  const byUserGame = new Map<number, Map<GameId, Accumulator>>();

  for (const s of scores) {
    const points = pointsFor(s.game, s.value, s.details);
    const games = byUserGame.get(s.userId) ?? new Map<GameId, Accumulator>();
    byUserGame.set(s.userId, games);
    const acc = games.get(s.game);
    if (!acc) {
      games.set(s.game, { points, count: 1, bestValue: s.value, bestDisplay: s.display });
      continue;
    }
    acc.points += points;
    acc.count += 1;
    if (isBetter(s.game, s.value, acc.bestValue)) {
      acc.bestValue = s.value;
      acc.bestDisplay = s.display;
    }
  }

  const perGame = Object.fromEntries(
    GAME_IDS.map((game) => {
      const rows = members
        .flatMap((player) => {
          const acc = byUserGame.get(player.id)?.get(game);
          return acc ? [{ player, acc }] : [];
        })
        .sort(
          (a, b) =>
            b.acc.points - a.acc.points ||
            (isBetter(game, a.acc.bestValue, b.acc.bestValue) ? -1 : 0) ||
            (isBetter(game, b.acc.bestValue, a.acc.bestValue) ? 1 : 0) ||
            a.player.name.localeCompare(b.player.name, 'fr'),
        );
      const ranks = assignRanks(rows, (a, b) => a.acc.points === b.acc.points && a.acc.bestValue === b.acc.bestValue);
      const gameRows: GameRow[] = rows.map(({ player, acc }, i) => ({
        rank: ranks[i] ?? i + 1,
        player,
        points: acc.points,
        count: acc.count,
        average: Math.round(acc.points / acc.count),
        best: acc.bestDisplay,
      }));
      return [game, gameRows];
    }),
  ) as Record<GameId, GameRow[]>;

  const overallUnranked = members.map((player) => {
    const games = byUserGame.get(player.id);
    const byGame: Partial<Record<GameId, GameCell>> = {};
    let total = 0;
    let played = 0;
    for (const [game, acc] of games ?? []) {
      byGame[game] = { points: acc.points, count: acc.count, display: acc.count === 1 ? acc.bestDisplay : null };
      total += acc.points;
      played += acc.count;
    }
    return { player, total, played, byGame };
  });

  overallUnranked.sort(
    (a, b) =>
      b.total - a.total ||
      Number(b.played > 0) - Number(a.played > 0) ||
      a.player.name.localeCompare(b.player.name, 'fr'),
  );
  const ranks = assignRanks(overallUnranked, (a, b) => a.total === b.total);
  const overall: OverallRow[] = overallUnranked.map((row, i) => ({
    ...row,
    rank: row.played > 0 ? (ranks[i] ?? i + 1) : null,
  }));

  return { overall, perGame };
}
