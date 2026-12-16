import { BADGES, computeBadges, type BadgeId } from './badges.ts';
import { ofGame, totalsByPlayer } from './daily.ts';
import { addDays, periodRange, type IsoDate } from './dates.ts';
import { GAME_IDS, pointsFor, type GameId } from './games.ts';
import { computeStandings, type OverallRow, type PlayerRef } from './leaderboard.ts';
import { bestOf, brokenRecords, compareResults, type BrokenRecord, type RecordEntry } from './records.ts';

/** Nombre de parties précédentes au jeu pour qu'une moyenne veuille dire quelque chose. */
const MIN_PREVIOUS = 3;

/** Résultat comparé à la moyenne du joueur sur ce jeu avant cette partie. */
export interface Highlight {
  player: PlayerRef;
  game: GameId;
  date: IsoDate;
  display: string;
  points: number;
  average: number;
}

export interface Comeback {
  player: PlayerRef;
  /** Points de plus que la semaine d'avant. */
  gain: number;
  total: number;
}

export interface Recap {
  start: IsoDate;
  end: IsoDate;
  /** La semaine n'est pas finie : le classement peut encore changer. */
  inProgress: boolean;
  standings: OverallRow[];
  best: Highlight | null;
  worst: Highlight | null;
  /** null aussi tant que la semaine est en cours : elle se comparerait à une semaine entière. */
  comeback: Comeback | null;
  records: (BrokenRecord & { player: PlayerRef; display: string })[];
  badges: { player: PlayerRef; id: BadgeId; name: string; date: IsoDate }[];
}

const gapOf = (h: Highlight): number => h.points - h.average;

/** Chaque partie de la semaine comparée à la moyenne du joueur d'avant, quand il y a assez de recul. */
function highlights(members: PlayerRef[], scores: RecordEntry[], start: IsoDate, end: IsoDate): Highlight[] {
  return members.flatMap((player) =>
    GAME_IDS.flatMap((game) => {
      const plays = ofGame(scores, game)
        .filter((s) => s.userId === player.id && s.puzzleDate <= end)
        .sort((a, b) => a.puzzleDate.localeCompare(b.puzzleDate))
        .map((s) => ({ s, points: pointsFor(game, s.value, s.details) }));
      return plays.flatMap(({ s, points }, i): Highlight[] => {
        if (s.puzzleDate < start || i < MIN_PREVIOUS) return [];
        const average = Math.round(plays.slice(0, i).reduce((sum, p) => sum + p.points, 0) / i);
        return [{ player, game, date: s.puzzleDate, display: s.display, points, average }];
      });
    }),
  );
}

function comebackOf(members: PlayerRef[], week: RecordEntry[], previous: RecordEntry[]): Comeback | null {
  const before = totalsByPlayer(previous);
  const after = totalsByPlayer(week);
  return members.reduce<Comeback | null>((top, player) => {
    const total = after.get(player.id);
    const base = before.get(player.id);
    // Sans semaine précédente, ce serait une arrivée, pas une remontée.
    if (total === undefined || base === undefined || total - base <= (top?.gain ?? 0)) return top;
    return { player, gain: total - base, total };
  }, null);
}

/** Le record du groupe n'est attribué qu'à ceux qui ont fait le meilleur résultat de la semaine. */
function recordsOf(members: PlayerRef[], week: RecordEntry[], before: RecordEntry[]): Recap['records'] {
  return members.flatMap((player) => {
    const mine = week.filter((s) => s.userId === player.id);
    return brokenRecords(player.id, before, mine).flatMap(({ game, scope }) => {
      const best = bestOf(ofGame(mine, game));
      const top = bestOf(ofGame(week, game));
      if (!best || !top) return [];
      const holds = scope === 'group' && compareResults(best, top) === 0;
      return [{ player, game, scope: holds ? ('group' as const) : ('personal' as const), display: best.display }];
    });
  });
}

/** Récap de la semaine contenant `anchor`, depuis tous les scores du groupe. Fonction pure. */
export function computeRecap(members: PlayerRef[], scores: RecordEntry[], anchor: IsoDate, today: IsoDate): Recap {
  const { start, end } = periodRange('week', anchor);
  const inProgress = end >= today;
  const week = scores.filter((s) => s.puzzleDate >= start && s.puzzleDate <= end);
  const before = scores.filter((s) => s.puzzleDate < start);
  const previous = before.filter((s) => s.puzzleDate >= addDays(start, -7));
  const compared = highlights(members, scores, start, end).sort((a, b) => gapOf(b) - gapOf(a));
  const best = compared[0];
  const worst = compared.at(-1);
  const earned = computeBadges(scores, today);

  return {
    start,
    end,
    inProgress,
    standings: computeStandings(members, week).overall,
    best: best && gapOf(best) > 0 ? best : null,
    worst: worst && gapOf(worst) < 0 ? worst : null,
    comeback: inProgress ? null : comebackOf(members, week, previous),
    records: recordsOf(members, week, before).sort((a, b) => a.scope.localeCompare(b.scope)),
    badges: members.flatMap((player) =>
      BADGES.flatMap(({ id, name }) => {
        const date = earned.get(player.id)?.get(id);
        return date !== undefined && date >= start && date <= end ? [{ player, id, name, date }] : [];
      }),
    ),
  };
}
