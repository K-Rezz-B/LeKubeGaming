import { addDays, isWeekend, type IsoDate } from './dates.ts';

/** Série de jours joués : le week-end ne la casse pas, et y jouer ajoute un jour. */
export interface Streak {
  current: number;
  best: number;
}

/** Vrai si un jour ouvré sans partie se trouve entre `from` et `to` (bornes exclues). */
function missesWorkday(from: IsoDate, to: IsoDate): boolean {
  for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) {
    if (!isWeekend(day)) return true;
  }
  return false;
}

/** Longueur de la série à chaque jour joué, du plus ancien au plus récent. */
export function streakRuns(dates: Iterable<IsoDate>): { date: IsoDate; length: number }[] {
  const runs: { date: IsoDate; length: number }[] = [];
  for (const date of [...new Set(dates)].sort()) {
    const last = runs.at(-1);
    runs.push({ date, length: last && !missesWorkday(last.date, date) ? last.length + 1 : 1 });
  }
  return runs;
}

/** Série en cours et meilleure série. Tant que `today` n'est pas fini, ne pas avoir joué ne casse rien. */
export function computeStreak(dates: Iterable<IsoDate>, today: IsoDate): Streak {
  const runs = streakRuns(dates);
  const last = runs.at(-1);
  return {
    current: last && !missesWorkday(last.date, today) ? last.length : 0,
    best: Math.max(0, ...runs.map((r) => r.length)),
  };
}
