import { groupSorted, ofGame, winnersOf } from './daily.ts';
import { periodRange, type IsoDate } from './dates.ts';
import { GAME_IDS, pointsFor } from './games.ts';
import type { RecordEntry } from './records.ts';
import { streakRuns } from './streaks.ts';

/**
 * Badges : tout est recalculé depuis les scores, rien n'est stocké. Un badge gagné le reste,
 * sauf si un score est ajouté en retard ou supprimé. Les victoires attendent la fin de la journée ou de la semaine.
 */

export const BADGE_FAMILIES = ['regularity', 'wins', 'feats', 'volume'] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];

interface BadgeDefinition {
  id: string;
  family: BadgeFamily;
  name: string;
  /** Condition, à l'infinitif. */
  hint: string;
}

export const BADGES = [
  { id: 'streak-5', family: 'regularity', name: 'Semaine pleine', hint: 'Jouer 5 jours ouvrés d’affilée' },
  { id: 'streak-20', family: 'regularity', name: 'Mois plein', hint: 'Jouer 20 jours ouvrés d’affilée' },
  { id: 'streak-60', family: 'regularity', name: 'Trimestre plein', hint: 'Jouer 60 jours ouvrés d’affilée' },
  { id: 'day-1', family: 'wins', name: 'Première victoire', hint: 'Gagner une journée' },
  { id: 'day-3', family: 'wins', name: 'Triplé', hint: 'Gagner 3 journées d’affilée' },
  { id: 'day-5', family: 'wins', name: 'Intouchable', hint: 'Gagner 5 journées d’affilée' },
  { id: 'week-1', family: 'wins', name: 'Semaine gagnée', hint: 'Finir une semaine en tête' },
  { id: 'slam', family: 'feats', name: 'Grand chelem', hint: 'Finir une journée 1er à tous les jeux' },
  { id: 'flagle-1', family: 'feats', name: 'Du premier coup', hint: 'Trouver Flagle au premier essai' },
  { id: 'hundred', family: 'feats', name: 'Sans faute', hint: 'Faire 100 points à un jeu' },
  { id: 'games-100', family: 'volume', name: '100 parties', hint: 'Enregistrer 100 parties' },
  { id: 'games-500', family: 'volume', name: '500 parties', hint: 'Enregistrer 500 parties' },
  { id: 'games-1000', family: 'volume', name: '1 000 parties', hint: 'Enregistrer 1 000 parties' },
  { id: 'all-games', family: 'volume', name: 'Touche-à-tout', hint: 'Essayer tous les jeux' },
] as const satisfies readonly BadgeDefinition[];

export type BadgeId = (typeof BADGES)[number]['id'];

const STREAK_STEPS: readonly [number, BadgeId][] = [
  [5, 'streak-5'],
  [20, 'streak-20'],
  [60, 'streak-60'],
];
const DAY_WIN_STEPS: readonly [number, BadgeId][] = [
  [1, 'day-1'],
  [3, 'day-3'],
  [5, 'day-5'],
];
const VOLUME_STEPS: readonly [number, BadgeId][] = [
  [100, 'games-100'],
  [500, 'games-500'],
  [1000, 'games-1000'],
];

/** Un grand chelem sur un ou deux jeux n'en serait pas un. */
const SLAM_MIN_GAMES = 3;

/** Date à laquelle chaque badge a été gagné pour la première fois. */
export type EarnedBadges = ReadonlyMap<BadgeId, IsoDate>;

/** Premiers à tous les jeux disputés (à deux joueurs ou plus) de la journée, ex aequo compris. */
function slamWinners(dayScores: RecordEntry[]): number[] {
  const winners = GAME_IDS.map((game) => winnersOf(ofGame(dayScores, game))).filter((w) => w.size > 0);
  if (winners.length < SLAM_MIN_GAMES) return [];
  return [...(winners[0] ?? [])].filter((userId) => winners.every((w) => w.has(userId)));
}

/** Badges de chaque joueur du groupe. Fonction pure. */
export function computeBadges(scores: RecordEntry[], today: IsoDate): Map<number, EarnedBadges> {
  const earned = new Map<number, Map<BadgeId, IsoDate>>();
  const give = (userId: number, badge: BadgeId, date: IsoDate): void => {
    const mine = earned.get(userId) ?? new Map<BadgeId, IsoDate>();
    earned.set(userId, mine);
    if (!mine.has(badge)) mine.set(badge, date);
  };

  for (const userId of new Set(scores.map((s) => s.userId))) {
    const mine = scores
      .filter((s) => s.userId === userId)
      .sort((a, b) => a.puzzleDate.localeCompare(b.puzzleDate) || a.submittedAt.localeCompare(b.submittedAt));
    for (const { date, length } of streakRuns(mine.map((s) => s.puzzleDate))) {
      for (const [step, badge] of STREAK_STEPS) if (length >= step) give(userId, badge, date);
    }
    const tried = new Set<string>();
    mine.forEach((s, i) => {
      for (const [step, badge] of VOLUME_STEPS) if (i + 1 === step) give(userId, badge, s.puzzleDate);
      if (s.game === 'flagle' && s.value === 1) give(userId, 'flagle-1', s.puzzleDate);
      if (pointsFor(s.game, s.value, s.details) === 100) give(userId, 'hundred', s.puzzleDate);
      tried.add(s.game);
      if (tried.size === GAME_IDS.length) give(userId, 'all-games', s.puzzleDate);
    });
  }

  const runs = new Map<number, number>();
  for (const [date, dayScores] of groupSorted(scores, (s) => s.puzzleDate)) {
    if (date >= today) continue;
    const winners = winnersOf(dayScores);
    // Une journée jouée seul ne compte ni pour ni contre.
    if (winners.size === 0) continue;
    for (const userId of [...runs.keys()]) if (!winners.has(userId)) runs.delete(userId);
    for (const userId of winners) {
      const run = (runs.get(userId) ?? 0) + 1;
      runs.set(userId, run);
      for (const [step, badge] of DAY_WIN_STEPS) if (run === step) give(userId, badge, date);
    }
    for (const userId of slamWinners(dayScores)) give(userId, 'slam', date);
  }

  for (const [start, weekScores] of groupSorted(scores, (s) => periodRange('week', s.puzzleDate).start)) {
    const { end } = periodRange('week', start);
    if (end >= today) continue;
    for (const userId of winnersOf(weekScores)) give(userId, 'week-1', end);
  }
  return earned;
}

/** Badges que le joueur n'avait pas avant ses nouveaux résultats. */
export function newBadges(userId: number, before: RecordEntry[], created: RecordEntry[], today: IsoDate): BadgeId[] {
  const had = computeBadges(before, today).get(userId);
  const has = computeBadges([...before, ...created], today).get(userId);
  return [...(has?.keys() ?? [])].filter((badge) => !had?.has(badge));
}

/** Avancement affiché sur un badge pas encore gagné, quand il se compte. */
export function badgeProgress(
  badge: BadgeId,
  player: { streak: number; played: number; games: number },
): { value: number; target: number } | null {
  const streak = STREAK_STEPS.find(([, id]) => id === badge);
  if (streak) return { value: player.streak, target: streak[0] };
  const volume = VOLUME_STEPS.find(([, id]) => id === badge);
  if (volume) return { value: player.played, target: volume[0] };
  return badge === 'all-games' ? { value: player.games, target: GAME_IDS.length } : null;
}
