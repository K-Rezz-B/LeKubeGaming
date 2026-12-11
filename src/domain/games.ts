import { ShareParseError } from './errors.ts';
import { addDays, fromEnglishDate, isIsoDate, type IsoDate } from './dates.ts';

/**
 * Définition des jeux : reconnaissance du texte de partage, extraction du résultat
 * et barème 0-100. C'est le SEUL fichier à modifier pour ajouter un jeu ou changer un barème
 * (les points sont recalculés à la lecture, le changement est donc rétroactif).
 */

export const GAME_IDS = ['extraplot', 'flagle', 'globle', 'fermi', 'roadle', 'dailygeo-pays', 'bordivide'] as const;
export type GameId = (typeof GAME_IDS)[number];

export type Details = Record<string, string | number>;

export interface ParsedShare {
  game: GameId;
  puzzleDate: IsoDate;
  /** Identifiant lisible du puzzle : « #1716 », « No. 122 », « 2026-11-25 ». */
  puzzleLabel: string;
  /** Métrique brute qui sert au classement et au calcul des points. */
  value: number;
  /** Résultat tel qu'affiché : « 2/6 », « 2 491 / 5 000 », « 6 essais », « 1.28× ». */
  display: string;
  details: Details;
}

export interface GameDefinition {
  id: GameId;
  name: string;
  emoji: string;
  url: string;
  /** Sens de la métrique brute, pour départager deux résultats aux mêmes points. */
  better: 'higher' | 'lower';
  /** Barème expliqué à l'utilisateur. */
  scoring: string;
  /** Repère le début d'un texte de partage (drapeau g obligatoire). */
  start: RegExp;
  parse(block: string): ParsedShare;
  points(value: number, details: Details): number;
}

/**
 * Puzzles numérotés : numéro connu ↔ date connue (relevés sur des partages du 2026-11-25).
 * Roadle : n°1 = 2026-11-15, date de lancement de l'édition France dans le code du jeu.
 */
export const PUZZLE_ANCHORS: Readonly<Record<'flagle' | 'fermi' | 'roadle', { number: number; date: IsoDate }>> = {
  flagle: { number: 1716, date: '2026-11-25' },
  fermi: { number: 122, date: '2026-11-25' },
  roadle: { number: 11, date: '2026-11-25' },
};

const SQUARES = /[🟩🟨🟧🟥🟦🟪🟫⬛⬜]/u;
const NUMBER_FR = new Intl.NumberFormat('fr-FR');

const clampPoints = (x: number): number => Math.round(Math.min(100, Math.max(0, x)));

const toInt = (s: string): number => Number(s.replace(/\D/g, ''));

function dateFromNumber(anchor: { number: number; date: IsoDate }, n: number): IsoDate {
  return addDays(anchor.date, n - anchor.number);
}

/** Lignes composées uniquement de carrés de couleur (grille d'emojis). */
function gridLines(block: string): string[] {
  return block
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SQUARES.test(line) && line.replace(/[🟩🟨🟧🟥🟦🟪🟫⬛⬜\s]/gu, '') === '');
}

function requireMatch(re: RegExp, block: string, message: string): RegExpExecArray {
  const m = re.exec(block);
  if (!m) throw new ShareParseError(message);
  return m;
}

function requireDate(month: string | undefined, day: string | undefined, year: string | undefined): IsoDate {
  const iso = month && day && year ? fromEnglishDate(month, day, year) : null;
  if (!iso) throw new ShareParseError('Date du puzzle illisible.');
  return iso;
}

const extraplot: GameDefinition = {
  id: 'extraplot',
  name: 'Extraplot',
  emoji: '📈',
  url: 'https://guessdash.com/extraplot',
  better: 'higher',
  scoring: 'Score / 5 000 → 2 491 = 50 pts',
  start: /extraplot\s*[·•|:–—-]\s*[a-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}/gi,
  parse(block) {
    const d = requireMatch(
      /extraplot\s*[·•|:–—-]\s*([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i,
      block,
      'En-tête « Extraplot · <date> » introuvable.',
    );
    const puzzleDate = requireDate(d[1], d[2], d[3]);
    const s = requireMatch(
      /(\d+(?:[,.   ]\d{3})*)\s*\/\s*(\d+(?:[,.   ]\d{3})*)/,
      block,
      'Score « X / 5,000 » introuvable.',
    );
    const score = toInt(s[1] ?? '');
    const max = toInt(s[2] ?? '');
    if (!(max > 0) || score > max) throw new ShareParseError('Score Extraplot incohérent.');

    const details: Details = { max };
    const grid = gridLines(block)[0];
    if (grid) details.grid = grid;
    const challenge = /guessdash\.com\/extraplot\?c=([A-Za-z0-9_-]{1,32})/i.exec(block)?.[1];
    if (challenge) details.challengeUrl = `https://guessdash.com/extraplot?c=${challenge}`;

    return {
      game: 'extraplot',
      puzzleDate,
      puzzleLabel: puzzleDate,
      value: score,
      display: `${NUMBER_FR.format(score)} / ${NUMBER_FR.format(max)}`,
      details,
    };
  },
  points(value, details) {
    const max = typeof details.max === 'number' && details.max > 0 ? details.max : 5000;
    return clampPoints((100 * value) / max);
  },
};

const flagle: GameDefinition = {
  id: 'flagle',
  name: 'Flagle',
  emoji: '🏁',
  url: 'https://flagle-game.com/daily',
  better: 'lower',
  scoring: '1/6 = 100 · 2/6 = 83 · … · 6/6 = 17 · X = 0',
  start: /flagle\s*#\s*\d+/gi,
  parse(block) {
    const m = requireMatch(
      /flagle\s*#\s*(\d+)\s*[-–—:]?\s*([0-9]+|X)\s*\/\s*(\d+)/i,
      block,
      'Ligne « Flagle #<n> - X/6 » introuvable.',
    );
    const number = Number(m[1]);
    const maxGuesses = Number(m[3]);
    const failed = (m[2] ?? '').toUpperCase() === 'X';
    const guesses = failed ? maxGuesses + 1 : Number(m[2]);
    if (!(maxGuesses > 0) || guesses < 1 || guesses > maxGuesses + 1) {
      throw new ShareParseError('Nombre d’essais Flagle incohérent.');
    }
    const details: Details = { maxGuesses };
    const grid = gridLines(block);
    if (grid.length > 0) details.grid = grid.join('\n');

    return {
      game: 'flagle',
      puzzleDate: dateFromNumber(PUZZLE_ANCHORS.flagle, number),
      puzzleLabel: `#${number}`,
      value: guesses,
      display: `${failed ? 'X' : guesses}/${maxGuesses}`,
      details,
    };
  },
  points(value, details) {
    const max = typeof details.maxGuesses === 'number' && details.maxGuesses > 0 ? details.maxGuesses : 6;
    return value > max ? 0 : clampPoints((100 * (max + 1 - value)) / max);
  },
};

const globle: GameDefinition = {
  id: 'globle',
  name: 'Globle',
  emoji: '🌍',
  url: 'https://globle-game.com/',
  better: 'lower',
  scoring: '1 essai = 100, -5 pts par essai en plus (6 = 75, 21+ = 0)',
  start: /[🌎🌍🌏][^\n]*\d{4}[^\n]*[🌎🌍🌏]/gu,
  parse(block) {
    const d = requireMatch(
      /[🌎🌍🌏]\s*([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/iu,
      block,
      'En-tête « 🌎 <date> 🌍 » introuvable.',
    );
    const puzzleDate = requireDate(d[1], d[2], d[3]);
    const g = requireMatch(/=\s*(\d+)\s*$/m, block, 'Nombre d’essais « = N » introuvable.');
    const guesses = Number(g[1]);
    if (guesses < 1) throw new ShareParseError('Nombre d’essais Globle incohérent.');

    const details: Details = {};
    const streak = /🔥\s*(\d+)/u.exec(block)?.[1];
    if (streak) details.streak = Number(streak);
    const avg = /avg\.?\s*guesses\s*:\s*(\d+(?:\.\d+)?)/i.exec(block)?.[1];
    if (avg) details.averageGuesses = Number(avg);

    return {
      game: 'globle',
      puzzleDate,
      puzzleLabel: puzzleDate,
      value: guesses,
      display: `${guesses} essai${guesses > 1 ? 's' : ''}`,
      details,
    };
  },
  points(value) {
    return clampPoints(100 - (value - 1) * 5);
  },
};

const fermi: GameDefinition = {
  id: 'fermi',
  name: 'Fermi',
  emoji: '🧮',
  url: 'http://fermi.gg/',
  better: 'lower',
  scoring: 'Écart ×1.00 = 100 · ×1.28 = 89 · ×2 = 70 · ×10 = 0',
  start: /fermi\s*[·•|:–—-]?\s*no\.?\s*\d+/gi,
  parse(block) {
    const n = requireMatch(/fermi\s*[·•|:–—-]?\s*no\.?\s*(\d+)/i, block, 'En-tête « Fermi · No. <n> » introuvable.');
    const number = Number(n[1]);
    const s = requireMatch(/(\d+(?:[.,]\d+)?)\s*[×x]\s*score/i, block, 'Score final « 1.28× score » introuvable.');
    const ratio = Number((s[1] ?? '').replace(',', '.'));
    if (!Number.isFinite(ratio) || ratio <= 0) throw new ShareParseError('Score Fermi incohérent.');

    const details: Details = {};
    const top = /top\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(block)?.[1];
    if (top) details.topPercent = Number(top.replace(',', '.'));
    const rounds = [...block.matchAll(/^\s*\d{1,2}\s*[↑↓=✓✔]?\s*(\d+(?:\.\d+)?)\s*[×x]\s*$/gmu)].map((r) => `${r[1]}×`);
    if (rounds.length > 0) details.rounds = rounds.join(' · ');

    return {
      game: 'fermi',
      puzzleDate: dateFromNumber(PUZZLE_ANCHORS.fermi, number),
      puzzleLabel: `No. ${number}`,
      value: ratio,
      display: `${ratio.toFixed(2)}×`,
      details,
    };
  },
  points(value) {
    return clampPoints(100 * (1 - Math.log10(Math.max(1, value))));
  },
};

const roadle: GameDefinition = {
  id: 'roadle',
  name: 'Roadle',
  emoji: '🚗',
  url: 'https://roadle.app/',
  better: 'higher',
  scoring: 'Part du trajet parcourue → 378 / 801 km = 47 pts, arrivée = 100',
  start: /roadle\s*n[°º]\s*\d+/gi,
  parse(block) {
    const head = requireMatch(
      /roadle\s*n[°º]\s*(\d+)(\s*\(rejou[ée]e\))?\s*[·•|:–—-]\s*([^\n]*?)\s*(?:→|->)\s*([^\n]+?)\s*$/im,
      block,
      'En-tête « Roadle n°<n> · <départ> → Paris » introuvable.',
    );
    // Roadle compte une seule partie par jour : une route rejouée est « hors classement ».
    if (head[2]) throw new ShareParseError('Partie rejouée : hors classement.');
    // Chaque pays a sa propre numérotation : un autre pays donnerait une date fausse.
    if ((head[4] ?? '').toLowerCase() !== 'paris') {
      throw new ShareParseError('Seule l’édition France de Roadle (arrivée à Paris) est prise en compte.');
    }
    const number = Number(head[1]);
    const d = requireMatch(/(\d+)\s*\/\s*(\d+)\s*km\b/i, block, 'Distance « X / Y km » introuvable.');
    const km = Number(d[1]);
    const total = Number(d[2]);
    if (!(total > 0) || km > total) throw new ShareParseError('Distance Roadle incohérente.');

    const details: Details = { km, total, route: `${head[3] ?? ''} → Paris` };
    const grid = gridLines(block)[0];
    if (grid) details.grid = grid;

    return {
      game: 'roadle',
      puzzleDate: dateFromNumber(PUZZLE_ANCHORS.roadle, number),
      puzzleLabel: `n°${number}`,
      // Part du trajet et non km bruts : la longueur de la route change chaque jour.
      value: km / total,
      display: `${NUMBER_FR.format(km)} / ${NUMBER_FR.format(total)} km`,
      details,
    };
  },
  points(value) {
    return clampPoints(100 * value);
  },
};

/** « Voir la réponse » : classé derrière toute partie résolue (le lien du jeu plafonne les essais à 999). */
const DAILYGEO_REVEALED = 1000;

const dailygeoPays: GameDefinition = {
  id: 'dailygeo-pays',
  name: 'DailyGeo Pays',
  emoji: '🗺️',
  url: 'https://dailygeo.live/fr/mode/countries',
  better: 'lower',
  scoring: '1 essai = 100, -12,5 pts par essai en plus (2 = 88, 5 = 50, 9+ = 0), réponse vue = 0',
  start: /(?:[🌎🌍🌏]\s*)?dailygeo\s+pays\b/giu,
  parse(block) {
    // Le jeu écrit le nombre d'essais en chiffres gras Unicode (𝟐) : NFKC les ramène en chiffres ASCII.
    const text = block.normalize('NFKC');
    const head = requireMatch(
      /dailygeo\s+pays\s*[-–—]\s*(?:(\d+)\s*essais?|r[ée]ponse\s+r[ée]v[ée]l[ée]e\s+apr[èe]s\s+(\d+)\s*essais?)/i,
      text,
      'En-tête « DailyGeo Pays - N essais » introuvable.',
    );
    const revealed = head[2] !== undefined;
    const guesses = Number(head[1] ?? head[2]);
    if (!(guesses >= 1)) throw new ShareParseError('Nombre d’essais DailyGeo incohérent.');
    // Le texte ne donne pas la date : elle n'est que dans le lien (s=countries-AAAAMMJJ-…).
    const u = requireMatch(
      /[?&]s=countries-(\d{4})(\d{2})(\d{2})-/i,
      text,
      'Lien « dailygeo.live/…?s=countries-AAAAMMJJ-… » introuvable : il donne la date du puzzle.',
    );
    const puzzleDate = `${u[1]}-${u[2]}-${u[3]}`;
    if (!isIsoDate(puzzleDate)) throw new ShareParseError('Date du puzzle illisible.');

    const details: Details = { guesses };
    const top = /top\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(text)?.[1];
    if (top) details.topPercent = Number(top.replace(',', '.'));
    const grid = gridLines(text);
    if (grid.length > 0) details.grid = grid.join('\n');
    const tries = `${guesses} essai${guesses > 1 ? 's' : ''}`;

    return {
      game: 'dailygeo-pays',
      puzzleDate,
      puzzleLabel: puzzleDate,
      value: revealed ? DAILYGEO_REVEALED : guesses,
      display: revealed ? `réponse vue (${tries})` : tries,
      details,
    };
  },
  points(value) {
    // Barème de la ligue DailyGeo (8 pts au 1er essai, -1 par essai, 0 à 9 essais) ramené sur 100.
    return clampPoints((100 * (9 - value)) / 8);
  },
};

/** Même éditeur et même format de partage qu'Extraplot (guessdash.com). */
const bordivide: GameDefinition = {
  id: 'bordivide',
  name: 'Bordivide',
  emoji: '🧭',
  url: 'https://guessdash.com/bordivide',
  better: 'higher',
  scoring: 'Score / 6 000 → 4 170 = 70 pts',
  start: /bordivide\s*[·•|:–—-]\s*[a-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}/gi,
  parse(block) {
    const d = requireMatch(
      /bordivide\s*[·•|:–—-]\s*([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i,
      block,
      'En-tête « Bordivide · <date> » introuvable.',
    );
    const puzzleDate = requireDate(d[1], d[2], d[3]);
    const s = requireMatch(
      /(\d+(?:[,.   ]\d{3})*)\s*\/\s*(\d+(?:[,.   ]\d{3})*)/,
      block,
      'Score « X / 6,000 » introuvable.',
    );
    const score = toInt(s[1] ?? '');
    const max = toInt(s[2] ?? '');
    if (!(max > 0) || score > max) throw new ShareParseError('Score Bordivide incohérent.');

    const details: Details = { max };
    const grid = gridLines(block)[0];
    if (grid) details.grid = grid;
    const beat = /beat\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(block)?.[1];
    if (beat) details.beatPercent = Number(beat.replace(',', '.'));
    const challenge = /guessdash\.com\/bordivide\?c=([A-Za-z0-9_-]{1,32})/i.exec(block)?.[1];
    if (challenge) details.challengeUrl = `https://guessdash.com/bordivide?c=${challenge}`;

    return {
      game: 'bordivide',
      puzzleDate,
      puzzleLabel: puzzleDate,
      value: score,
      display: `${NUMBER_FR.format(score)} / ${NUMBER_FR.format(max)}`,
      details,
    };
  },
  points(value, details) {
    const max = typeof details.max === 'number' && details.max > 0 ? details.max : 6000;
    return clampPoints((100 * value) / max);
  },
};

export const GAMES: Readonly<Record<GameId, GameDefinition>> = {
  extraplot,
  flagle,
  globle,
  fermi,
  roadle,
  'dailygeo-pays': dailygeoPays,
  bordivide,
};

export function isGameId(value: string): value is GameId {
  return (GAME_IDS as readonly string[]).includes(value);
}

export interface ShareBlock {
  game: GameId;
  text: string;
}

/**
 * Découpe un collage pouvant contenir plusieurs partages (ex. les 4 jeux d'un coup)
 * en un bloc par partage, repéré par l'en-tête propre à chaque jeu.
 */
export function splitShares(text: string): ShareBlock[] {
  const starts: { game: GameId; index: number }[] = [];
  for (const game of GAME_IDS) {
    const re = new RegExp(GAMES[game].start.source, GAMES[game].start.flags);
    for (const m of text.matchAll(re)) starts.push({ game, index: m.index });
  }
  starts.sort((a, b) => a.index - b.index);
  return starts.map((s, i) => ({
    game: s.game,
    text: text.slice(s.index, starts[i + 1]?.index ?? text.length),
  }));
}

export function pointsFor(game: GameId, value: number, details: Details): number {
  return GAMES[game].points(value, details);
}
