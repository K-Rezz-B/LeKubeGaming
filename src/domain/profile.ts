import { BADGES, badgeProgress, computeBadges, type BadgeFamily, type BadgeId } from './badges.ts';
import { groupSorted, ofGame, totalsByPlayer, winnersOf } from './daily.ts';
import { addDays, isWeekend, type IsoDate } from './dates.ts';
import { computeDuel, duelSize, type Duel } from './duels.ts';
import { GAME_IDS, pointsFor, type GameId } from './games.ts';
import type { PlayerRef } from './leaderboard.ts';
import { computeRecords, type RecordEntry, type RecordRow } from './records.ts';
import { computeStreak, type Streak } from './streaks.ts';

const CURVE_DAYS = 30;
const CALENDAR_DAYS = 20;
/** En dessous, une moyenne ne dit rien des points forts ou faibles. */
const MIN_GAMES_FOR_LEVEL = 3;

export interface CurvePoint {
  date: IsoDate;
  /** null = le groupe a joué ce jour-là, pas le joueur. */
  points: number | null;
  /** Moyenne des totaux de ceux qui ont joué ce jour-là. */
  average: number;
}

export interface CalendarDay {
  date: IsoDate;
  state: 'won' | 'played' | 'missed';
}

export interface ProfileGame {
  count: number;
  average: number;
  /** Moyenne des autres joueurs du groupe ; null si personne d'autre n'y a joué. */
  othersAverage: number | null;
  record: Omit<RecordRow, 'player'>;
}

export interface ProfileBadge {
  id: BadgeId;
  family: BadgeFamily;
  name: string;
  hint: string;
  /** Date du gain ; null = pas encore gagné. */
  date: IsoDate | null;
  progress: { value: number; target: number } | null;
}

export interface Profile {
  player: PlayerRef;
  streak: Streak;
  played: number;
  daysPlayed: number;
  daysWon: number;
  average: number | null;
  calendar: CalendarDay[];
  curve: CurvePoint[];
  games: Partial<Record<GameId, ProfileGame>>;
  strengths: GameId[];
  weaknesses: GameId[];
  badges: ProfileBadge[];
  /** Du plus souvent rencontré au moins souvent. */
  duels: Duel[];
}

const mean = (values: number[]): number => Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);

const pointsOf = (s: RecordEntry): number => pointsFor(s.game, s.value, s.details);

/** Les derniers jours ouvrés (et les jours de week-end joués), du plus ancien au plus récent. */
function calendarOf(played: ReadonlySet<IsoDate>, won: ReadonlySet<IsoDate>, today: IsoDate): CalendarDay[] {
  const days: CalendarDay[] = [];
  // Aujourd'hui n'apparaît qu'une fois joué : la journée n'est pas encore manquée.
  let day = played.has(today) ? today : addDays(today, -1);
  while (days.length < CALENDAR_DAYS) {
    if (won.has(day)) days.push({ date: day, state: 'won' });
    else if (played.has(day)) days.push({ date: day, state: 'played' });
    else if (!isWeekend(day)) days.push({ date: day, state: 'missed' });
    day = addDays(day, -1);
  }
  return days.reverse();
}

function gamesOf(player: PlayerRef, members: PlayerRef[], scores: RecordEntry[]): Profile['games'] {
  const records = computeRecords(members, scores);
  const games: Profile['games'] = {};
  for (const game of GAME_IDS) {
    const row = records[game].find((r) => r.player.id === player.id);
    if (!row) continue;
    const all = ofGame(scores, game);
    const mine = all.filter((s) => s.userId === player.id).map(pointsOf);
    const others = all.filter((s) => s.userId !== player.id).map(pointsOf);
    games[game] = {
      count: mine.length,
      average: mean(mine),
      othersAverage: others.length > 0 ? mean(others) : null,
      record: { rank: row.rank, display: row.display, points: row.points, date: row.date },
    };
  }
  return games;
}

/** Jeux les plus au-dessus (ou en dessous) de la moyenne des autres, deux au plus. */
function levels(games: Profile['games'], sign: 1 | -1): GameId[] {
  return GAME_IDS.flatMap((game) => {
    const g = games[game];
    if (!g || g.othersAverage === null || g.count < MIN_GAMES_FOR_LEVEL) return [];
    const gap = (g.average - g.othersAverage) * sign;
    return gap > 0 ? [{ game, gap }] : [];
  })
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 2)
    .map(({ game }) => game);
}

/** Fiche d'un joueur dans un groupe, calculée depuis tous les scores du groupe. Fonction pure. */
export function computeProfile(
  player: PlayerRef,
  members: PlayerRef[],
  scores: RecordEntry[],
  today: IsoDate,
): Profile {
  const mine = scores.filter((s) => s.userId === player.id);
  const played = new Set(mine.map((s) => s.puzzleDate));
  const won = new Set<IsoDate>();
  const curve: CurvePoint[] = [];
  for (const [date, dayScores] of groupSorted(scores, (s) => s.puzzleDate)) {
    // La journée en cours n'est ni gagnée ni comparable.
    if (date >= today) continue;
    if (winnersOf(dayScores).has(player.id)) won.add(date);
    if (date < addDays(today, -CURVE_DAYS)) continue;
    const totals = totalsByPlayer(dayScores);
    curve.push({ date, points: totals.get(player.id) ?? null, average: mean([...totals.values()]) });
  }

  const streak = computeStreak(played, today);
  const games = gamesOf(player, members, scores);
  const earned = computeBadges(scores, today).get(player.id);
  const counters = { streak: streak.current, played: mine.length, games: Object.keys(games).length };

  return {
    player,
    streak,
    played: mine.length,
    daysPlayed: played.size,
    daysWon: won.size,
    average: mine.length > 0 ? mean(mine.map(pointsOf)) : null,
    calendar: calendarOf(played, won, today),
    curve,
    games,
    strengths: levels(games, 1),
    weaknesses: levels(games, -1),
    badges: BADGES.map((badge) => {
      const date = earned?.get(badge.id) ?? null;
      return { ...badge, date, progress: date === null ? badgeProgress(badge.id, counters) : null };
    }),
    duels: members
      .filter((m) => m.id !== player.id)
      .map((opponent) => computeDuel(player.id, opponent, scores))
      .sort((a, b) => duelSize(b) - duelSize(a)),
  };
}
