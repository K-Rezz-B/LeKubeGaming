/** Dates « calendrier » au format ISO YYYY-MM-DD, sans heure ni fuseau. */
export type IsoDate = string;

export const PERIODS = ['day', 'week', 'month', 'all'] as const;
export type Period = (typeof PERIODS)[number];

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const MONTHS: Readonly<Record<string, number>> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function toUtc(iso: IsoDate): Date {
  const m = ISO_RE.exec(iso);
  if (!m) throw new RangeError(`date ISO invalide : ${iso}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  const m = ISO_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return fromUtc(d) === value;
}

/** Date du jour dans le fuseau donné (ex. Europe/Paris). */
export function todayIn(timeZone: string, now: Date): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  return fromUtc(new Date(toUtc(iso).getTime() + days * DAY_MS));
}

/** Nombre de jours de `from` à `to` (positif si `to` est après `from`). */
export function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS);
}

/** « Nov 25, 2026 » → 2026-11-25. Renvoie null si la date n'existe pas. */
export function fromEnglishDate(month: string, day: string, year: string): IsoDate | null {
  const monthNumber = MONTHS[month.slice(0, 3).toLowerCase()];
  if (monthNumber === undefined) return null;
  const iso = `${year}-${String(monthNumber).padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

/** Bornes incluses de la période contenant `anchor` (semaine = lundi → dimanche). */
export function periodRange(period: Period, anchor: IsoDate): DateRange {
  switch (period) {
    case 'day':
      return { start: anchor, end: anchor };
    case 'week': {
      const weekday = (toUtc(anchor).getUTCDay() + 6) % 7; // lundi = 0
      const start = addDays(anchor, -weekday);
      return { start, end: addDays(start, 6) };
    }
    case 'month': {
      const d = toUtc(anchor);
      const start = fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
      const end = fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
      return { start, end };
    }
    case 'all':
      return { start: '0001-01-01', end: '9999-12-31' };
  }
}

/** Date d'ancrage de la période précédente (-1) ou suivante (+1). */
export function shiftPeriod(period: Period, anchor: IsoDate, direction: -1 | 1): IsoDate | null {
  switch (period) {
    case 'day':
      return addDays(anchor, direction);
    case 'week':
      return addDays(anchor, 7 * direction);
    case 'month': {
      const d = toUtc(anchor);
      return fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + direction, 1)));
    }
    case 'all':
      return null;
  }
}

/** Samedi ou dimanche. */
export function isWeekend(iso: IsoDate): boolean {
  return toUtc(iso).getUTCDay() % 6 === 0;
}
