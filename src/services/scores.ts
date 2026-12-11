import { diffDays, type IsoDate } from '../domain/dates.ts';
import { ShareParseError } from '../domain/errors.ts';
import { GAMES, splitShares, type GameId, type ParsedShare } from '../domain/games.ts';
import { UniqueViolation, type Repository, type StoredScore } from '../repositories/store.ts';

/** Un résultat ne peut pas être posté plus de N jours après le puzzle. */
export const MAX_AGE_DAYS = 7;

export interface AnalyzedItem {
  game: GameId;
  puzzleDate: IsoDate | null;
  puzzleLabel: string | null;
  display: string | null;
  points: number | null;
  /** Raison du refus ; null = prêt à être enregistré. */
  error: string | null;
  parsed: ParsedShare | null;
  rawText: string;
}

function checkDateWindow(puzzleDate: IsoDate, today: IsoDate): string | null {
  const age = diffDays(puzzleDate, today);
  if (age < -1) return `Puzzle daté du ${puzzleDate} : c'est dans le futur.`;
  if (age > MAX_AGE_DAYS) return `Puzzle du ${puzzleDate} : trop ancien (plus de ${MAX_AGE_DAYS} jours).`;
  return null;
}

/**
 * Analyse un collage (un ou plusieurs partages) pour un joueur, sans rien écrire.
 * Les doublons (déjà en base ou deux fois dans le collage) sont signalés.
 */
export async function analyzeShares(
  store: Repository,
  userId: number,
  text: string,
  today: IsoDate,
): Promise<AnalyzedItem[]> {
  const seen = new Set<string>();
  const items = splitShares(text).map(({ game, text: block }): AnalyzedItem => {
    const base = { game, rawText: block.trim() };
    let parsed: ParsedShare;
    try {
      parsed = GAMES[game].parse(block);
    } catch (err) {
      if (!(err instanceof ShareParseError)) throw err;
      return {
        ...base,
        puzzleDate: null,
        puzzleLabel: null,
        display: null,
        points: null,
        error: err.message,
        parsed: null,
      };
    }
    const key = `${game}|${parsed.puzzleDate}`;
    const error =
      checkDateWindow(parsed.puzzleDate, today) ??
      (seen.has(key) ? `Présent deux fois dans le collage (puzzle ${parsed.puzzleLabel}).` : null);
    seen.add(key);
    return {
      ...base,
      puzzleDate: parsed.puzzleDate,
      puzzleLabel: parsed.puzzleLabel,
      display: parsed.display,
      points: GAMES[game].points(parsed.value, parsed.details),
      error,
      parsed,
    };
  });

  // Doublons déjà en base : vérifiés en parallèle (une requête par jeu collé, 4 au plus en pratique).
  return Promise.all(
    items.map(async (item) =>
      item.error === null && item.parsed !== null && (await store.hasScore(userId, item.game, item.parsed.puzzleDate))
        ? { ...item, error: `Déjà enregistré pour le puzzle ${item.parsed.puzzleLabel}.` }
        : item,
    ),
  );
}

export interface SubmitResult {
  created: StoredScore[];
  rejected: AnalyzedItem[];
}

export async function submitShares(
  store: Repository,
  userId: number,
  text: string,
  today: IsoDate,
  now: Date,
): Promise<SubmitResult> {
  const created: StoredScore[] = [];
  const rejected: AnalyzedItem[] = [];
  for (const item of await analyzeShares(store, userId, text, today)) {
    if (item.error !== null || item.parsed === null) {
      rejected.push(item);
      continue;
    }
    try {
      created.push(
        await store.insertScore({ ...item.parsed, userId, rawText: item.rawText, submittedAt: now.toISOString() }),
      );
    } catch (err) {
      if (!(err instanceof UniqueViolation)) throw err;
      rejected.push({ ...item, error: `Déjà enregistré pour le puzzle ${item.parsed.puzzleLabel}.` });
    }
  }
  return { created, rejected };
}
