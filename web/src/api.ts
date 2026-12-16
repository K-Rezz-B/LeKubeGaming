/** Client HTTP typé de l'API. Les types reflètent les DTO renvoyés par le serveur. */

export type GameId =
  | 'extraplot'
  | 'flagle'
  | 'globle'
  | 'fermi'
  | 'roadle'
  | 'dailygeo-pays'
  | 'bordivide'
  | 'flagments'
  | 'travle'
  | 'tradle';
export type Period = 'day' | 'week' | 'month' | 'all';

export interface User {
  id: number;
  name: string;
}

export interface Group {
  id: number;
  name: string;
  inviteCode: string;
  memberCount: number;
  isOwner: boolean;
}

export interface Me {
  user: User;
  groups: Group[];
  today: string;
}

export interface Game {
  id: GameId;
  name: string;
  emoji: string;
  url: string;
  scoring: string;
}

export interface Score {
  id: number;
  game: GameId;
  puzzleDate: string;
  puzzleLabel: string;
  display: string;
  points: number;
  details: Record<string, string | number>;
  submittedAt: string;
}

export interface AnalyzedItem {
  game: GameId;
  puzzleDate: string | null;
  puzzleLabel: string | null;
  display: string | null;
  points: number | null;
  error: string | null;
}

export interface GameCell {
  points: number;
  count: number;
  display: string | null;
}

export interface OverallRow {
  rank: number | null;
  player: User;
  total: number;
  played: number;
  byGame: Partial<Record<GameId, GameCell>>;
}

export interface GameRow {
  rank: number;
  player: User;
  points: number;
  count: number;
  average: number;
  best: string;
}

export interface Leaderboard {
  period: Period;
  anchor: string;
  start: string | null;
  end: string | null;
  previous: string | null;
  next: string | null;
  members: User[];
  /** Série en cours par joueur (jours ouvrés) ; absent à zéro. */
  streaks: Record<number, number>;
  overall: OverallRow[];
  perGame: Record<GameId, GameRow[]>;
}

export interface RecordRow {
  rank: number;
  player: User;
  display: string;
  points: number;
  date: string;
}

export interface GroupRecords {
  members: User[];
  perGame: Record<GameId, RecordRow[]>;
}

export interface BrokenRecord {
  game: GameId;
  scope: 'group' | 'personal';
}

export interface NewBadge {
  id: string;
  name: string;
}

export type BadgeFamily = 'regularity' | 'wins' | 'feats' | 'volume';

export interface ProfileBadge {
  id: string;
  family: BadgeFamily;
  name: string;
  hint: string;
  date: string | null;
  progress: { value: number; target: number } | null;
}

export interface CurvePoint {
  date: string;
  points: number | null;
  average: number;
}

export interface ProfileGame {
  count: number;
  average: number;
  othersAverage: number | null;
  record: Omit<RecordRow, 'player'>;
}

export interface DuelTally {
  wins: number;
  losses: number;
  ties: number;
}

export interface Duel extends DuelTally {
  opponent: User;
  perGame: Partial<Record<GameId, DuelTally>>;
}

export interface Profile {
  members: User[];
  player: User;
  streak: { current: number; best: number };
  played: number;
  daysPlayed: number;
  daysWon: number;
  average: number | null;
  calendar: { date: string; state: 'won' | 'played' | 'missed' }[];
  curve: CurvePoint[];
  games: Partial<Record<GameId, ProfileGame>>;
  strengths: GameId[];
  weaknesses: GameId[];
  badges: ProfileBadge[];
  duels: Duel[];
}

export interface Highlight {
  player: User;
  game: GameId;
  date: string;
  display: string;
  points: number;
  average: number;
}

export interface Recap {
  start: string;
  end: string;
  inProgress: boolean;
  previous: string | null;
  next: string | null;
  standings: OverallRow[];
  best: Highlight | null;
  worst: Highlight | null;
  comeback: { player: User; gain: number; total: number } | null;
  records: (BrokenRecord & { player: User; display: string })[];
  badges: { player: User; id: string; name: string; date: string }[];
}

export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_MS = 10_000;

function errorMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('error' in data)) return null;
  const { error } = data;
  if (typeof error !== 'object' || error === null || !('message' in error)) return null;
  return typeof error.message === 'string' ? error.message : null;
}

async function request<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(method === 'POST' || method === 'PATCH'
        ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }
        : {}),
    });
  } catch (err) {
    throw new ApiError(
      0,
      err instanceof DOMException && err.name === 'TimeoutError'
        ? 'Le serveur met trop de temps à répondre.'
        : 'Impossible de joindre le serveur.',
    );
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Erreur ${res.status}`);
  return data as T;
}

const enc = encodeURIComponent;

export const api = {
  games: () => request<{ games: Game[] }>('GET', '/api/games'),

  async me(): Promise<Me | null> {
    try {
      return await request<Me>('GET', '/api/me');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },

  createSession: (name: string) => request<{ user: User }>('POST', '/api/session', { name }),
  rename: (name: string) => request<{ user: User }>('PATCH', '/api/me', { name }),
  logout: () => request<void>('POST', '/api/logout'),
  createLoginLink: () => request<{ token: string; expiresAt: string }>('POST', '/api/me/login-links'),
  login: (token: string) => request<{ user: User }>('POST', '/api/login', { token }),

  createGroup: (name: string) => request<{ group: Group }>('POST', '/api/groups', { name }),
  regenerateInvite: (groupId: number) => request<{ group: Group }>('POST', `/api/groups/${groupId}/invite`),
  invite: (code: string) =>
    request<{ group: { name: string; memberCount: number } }>('GET', `/api/invites/${enc(code)}`),
  join: (code: string) => request<{ group: Group }>('POST', `/api/invites/${enc(code)}/join`),

  leaderboard: (groupId: number, period: Period, date: string | null) =>
    request<Leaderboard>(
      'GET',
      `/api/groups/${groupId}/leaderboard?period=${period}${date ? `&date=${enc(date)}` : ''}`,
    ),

  records: (groupId: number) => request<GroupRecords>('GET', `/api/groups/${groupId}/records`),

  profile: (groupId: number, playerId: number) => request<Profile>('GET', `/api/groups/${groupId}/players/${playerId}`),

  recap: (groupId: number, date: string | null) =>
    request<Recap>('GET', `/api/groups/${groupId}/recap${date ? `?date=${enc(date)}` : ''}`),

  preview: (text: string) => request<{ items: AnalyzedItem[] }>('POST', '/api/scores/preview', { text }),
  submit: (text: string, groupId: number) =>
    request<{ created: Score[]; rejected: AnalyzedItem[]; records: BrokenRecord[]; badges: NewBadge[] }>(
      'POST',
      '/api/scores',
      { text, groupId },
    ),
  myScores: () => request<{ scores: Score[] }>('GET', '/api/me/scores'),
  deleteScore: (id: number) => request<void>('DELETE', `/api/scores/${id}`),
};
