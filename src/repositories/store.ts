import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { GAME_IDS, RETIRED_GAMES, type Details, type GameId } from '../domain/games.ts';
import type { IsoDate } from '../domain/dates.ts';

/**
 * Persistance dans un simple fichier JSON (un seul processus Node, usage entre collègues).
 * Les données vivent en mémoire ; chaque écriture réécrit le fichier entier de façon atomique
 * (fichier temporaire puis renommage), les écritures étant mises en file pour ne jamais se chevaucher.
 * Seul module qui connaît le format du fichier.
 */

const FILE_VERSION = 3;

/** Versions dont le format est le même, aux scores de jeux retirés depuis près (v1 : Wonderhop, v2 : TimeGuessr). */
const MIGRATABLE_VERSIONS: readonly unknown[] = [1, 2];

/** Met un fichier d'une version antérieure au format courant ; les autres formats sont laissés tels quels (refusés ensuite). */
function migrate(json: unknown): unknown {
  if (typeof json !== 'object' || json === null || !('version' in json)) return json;
  if (!MIGRATABLE_VERSIONS.includes(json.version)) return json;
  const old = json as { version: number; scores?: unknown };
  const scores = Array.isArray(old.scores)
    ? old.scores.filter(
        (s: unknown) => !(typeof s === 'object' && s !== null && 'game' in s && RETIRED_GAMES.includes(String(s.game))),
      )
    : old.scores;
  return { ...old, version: FILE_VERSION, scores };
}

const DetailsSchema = z.record(z.string(), z.union([z.string(), z.number()]));

const DataSchema = z.object({
  version: z.literal(FILE_VERSION),
  nextIds: z.object({ user: z.number().int(), group: z.number().int(), score: z.number().int() }),
  users: z.array(z.object({ id: z.number().int(), name: z.string(), nameKey: z.string(), createdAt: z.string() })),
  sessions: z.array(z.object({ tokenHash: z.string(), userId: z.number().int(), createdAt: z.string() })),
  loginLinks: z.array(z.object({ tokenHash: z.string(), userId: z.number().int(), expiresAt: z.string() })),
  groups: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      inviteCode: z.string(),
      ownerId: z.number().int(),
      createdAt: z.string(),
    }),
  ),
  memberships: z.array(z.object({ groupId: z.number().int(), userId: z.number().int(), joinedAt: z.string() })),
  scores: z.array(
    z.object({
      id: z.number().int(),
      userId: z.number().int(),
      game: z.enum(GAME_IDS),
      puzzleDate: z.string(),
      puzzleLabel: z.string(),
      value: z.number(),
      display: z.string(),
      details: DetailsSchema,
      rawText: z.string(),
      submittedAt: z.string(),
    }),
  ),
});

type Data = z.infer<typeof DataSchema>;
/** Contenu complet du fichier, pour l'import vers Postgres (scripts/db-import.ts). */
export type DataSnapshot = Data;
type ScoreRecord = Data['scores'][number];

const emptyData = (): Data => ({
  version: FILE_VERSION,
  nextIds: { user: 1, group: 1, score: 1 },
  users: [],
  sessions: [],
  loginLinks: [],
  groups: [],
  memberships: [],
  scores: [],
});

export interface User {
  id: number;
  name: string;
}

export interface Group {
  id: number;
  name: string;
  inviteCode: string;
  ownerId: number;
  memberCount: number;
}

export interface StoredScore {
  id: number;
  userId: number;
  game: GameId;
  puzzleDate: IsoDate;
  puzzleLabel: string;
  value: number;
  display: string;
  details: Details;
  submittedAt: string;
}

/** Jour où un joueur a enregistré au moins une partie. */
export interface PlayDate {
  userId: number;
  puzzleDate: IsoDate;
}

export interface NewScore {
  userId: number;
  game: GameId;
  puzzleDate: IsoDate;
  puzzleLabel: string;
  value: number;
  display: string;
  details: Details;
  rawText: string;
  submittedAt: string;
}

/** Violation d'unicité (pseudo, code d'invitation ou score déjà posté). */
export class UniqueViolation extends Error {
  override readonly name = 'UniqueViolation';
}

/** Fichier de données illisible : on refuse de démarrer plutôt que d'écraser des données. */
export class DataFileError extends Error {
  override readonly name = 'DataFileError';
}

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });

const toScore = (s: ScoreRecord): StoredScore => ({
  id: s.id,
  userId: s.userId,
  game: s.game,
  puzzleDate: s.puzzleDate,
  puzzleLabel: s.puzzleLabel,
  value: s.value,
  display: s.display,
  details: { ...s.details },
  submittedAt: s.submittedAt,
});

function isMissingFile(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT';
}

/** Windows peut refuser brièvement un renommage (antivirus, indexation) : quelques nouvelles tentatives. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      const busy =
        typeof err === 'object' && err !== null && 'code' in err && (err.code === 'EPERM' || err.code === 'EBUSY');
      if (!busy || attempt >= 5) throw err;
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
}

export class Store {
  readonly #file: string | null;
  readonly #data: Data;
  #writes: Promise<void> = Promise.resolve();

  private constructor(file: string | null, data: Data) {
    this.#file = file;
    this.#data = data;
  }

  /** Charge le fichier (créé au premier enregistrement s'il n'existe pas). `null` = mémoire seule (tests). */
  static async open(file: string | null): Promise<Store> {
    if (file === null) return new Store(null, emptyData());
    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch (err) {
      if (isMissingFile(err)) return new Store(file, emptyData());
      throw err;
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (err) {
      throw new DataFileError(`Fichier de données illisible (JSON invalide) : ${file}`, { cause: err });
    }
    const parsed = DataSchema.safeParse(migrate(json));
    if (!parsed.success) {
      throw new DataFileError(`Fichier de données au format inattendu : ${file}\n${z.prettifyError(parsed.error)}`, {
        cause: parsed.error,
      });
    }
    return new Store(file, parsed.data);
  }

  /** Copie de toutes les données (import vers Postgres). */
  snapshot(): DataSnapshot {
    return structuredClone(this.#data);
  }

  /** Attend la fin des écritures en cours. */
  async close(): Promise<void> {
    await this.#writes;
  }

  async ping(): Promise<boolean> {
    await this.#writes;
    return true;
  }

  /** Met en file une écriture atomique de l'état complet. Une écriture ratée est rattrapée par la suivante. */
  #persist(): Promise<void> {
    const file = this.#file;
    if (file === null) return Promise.resolve();
    const write = this.#writes.then(async () => {
      const tmp = `${file}.tmp`;
      await mkdir(dirname(file), { recursive: true });
      await writeFile(tmp, `${JSON.stringify(this.#data, null, 2)}\n`, 'utf8');
      await renameWithRetry(tmp, file);
    });
    // La file continue même si cette écriture échoue ; l'appelant, lui, reçoit l'erreur.
    this.#writes = write.catch(() => undefined);
    return write;
  }

  #memberCount(groupId: number): number {
    return this.#data.memberships.filter((m) => m.groupId === groupId).length;
  }

  #toGroup(g: Data['groups'][number]): Group {
    return {
      id: g.id,
      name: g.name,
      inviteCode: g.inviteCode,
      ownerId: g.ownerId,
      memberCount: this.#memberCount(g.id),
    };
  }

  #isMember(groupId: number, userId: number): boolean {
    return this.#data.memberships.some((m) => m.groupId === groupId && m.userId === userId);
  }

  // ── Utilisateurs & sessions ──────────────────────────────────────────

  async createUser(name: string, nameKey: string, now: string): Promise<User> {
    if (this.#data.users.some((u) => u.nameKey === nameKey)) throw new UniqueViolation('pseudo déjà pris');
    const id = this.#data.nextIds.user++;
    this.#data.users.push({ id, name, nameKey, createdAt: now });
    await this.#persist();
    return { id, name };
  }

  /** Renomme un joueur. `UniqueViolation` si le pseudo appartient déjà à un autre joueur. */
  async renameUser(userId: number, name: string, nameKey: string): Promise<User | null> {
    if (this.#data.users.some((u) => u.nameKey === nameKey && u.id !== userId)) {
      throw new UniqueViolation('pseudo déjà pris');
    }
    const user = this.#data.users.find((u) => u.id === userId);
    if (!user) return null;
    user.name = name;
    user.nameKey = nameKey;
    await this.#persist();
    return { id: user.id, name };
  }

  async createSession(tokenHash: string, userId: number, now: string): Promise<void> {
    this.#data.sessions.push({ tokenHash, userId, createdAt: now });
    await this.#persist();
  }

  async findUserBySession(tokenHash: string): Promise<User | null> {
    const session = this.#data.sessions.find((s) => s.tokenHash === tokenHash);
    const user = session && this.#data.users.find((u) => u.id === session.userId);
    return user ? { id: user.id, name: user.name } : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.#data.sessions = this.#data.sessions.filter((s) => s.tokenHash !== tokenHash);
    await this.#persist();
  }

  async createLoginLink(tokenHash: string, userId: number, expiresAt: string, now: string): Promise<void> {
    this.#data.loginLinks = this.#data.loginLinks.filter((l) => l.expiresAt >= now);
    this.#data.loginLinks.push({ tokenHash, userId, expiresAt });
    await this.#persist();
  }

  /** Consomme un lien de connexion (usage unique). Renvoie l'utilisateur s'il est encore valide. */
  async consumeLoginLink(tokenHash: string, now: string): Promise<User | null> {
    const link = this.#data.loginLinks.find((l) => l.tokenHash === tokenHash);
    if (!link) return null;
    this.#data.loginLinks = this.#data.loginLinks.filter((l) => l !== link);
    await this.#persist();
    if (link.expiresAt < now) return null;
    const user = this.#data.users.find((u) => u.id === link.userId);
    return user ? { id: user.id, name: user.name } : null;
  }

  // ── Groupes ──────────────────────────────────────────────────────────

  async createGroup(name: string, ownerId: number, inviteCode: string, now: string): Promise<Group> {
    if (this.#data.groups.some((g) => g.inviteCode === inviteCode)) throw new UniqueViolation('code déjà utilisé');
    const id = this.#data.nextIds.group++;
    this.#data.groups.push({ id, name, inviteCode, ownerId, createdAt: now });
    this.#data.memberships.push({ groupId: id, userId: ownerId, joinedAt: now });
    await this.#persist();
    return { id, name, inviteCode, ownerId, memberCount: 1 };
  }

  async listGroupsOf(userId: number): Promise<Group[]> {
    return this.#data.groups
      .filter((g) => this.#isMember(g.id, userId))
      .map((g) => this.#toGroup(g))
      .sort(byName);
  }

  /** Le groupe, seulement si `userId` en est membre. */
  async findGroupForMember(groupId: number, userId: number): Promise<Group | null> {
    const group = this.#data.groups.find((g) => g.id === groupId);
    return group && this.#isMember(group.id, userId) ? this.#toGroup(group) : null;
  }

  async findGroupByInvite(inviteCode: string): Promise<Group | null> {
    const group = this.#data.groups.find((g) => g.inviteCode === inviteCode);
    return group ? this.#toGroup(group) : null;
  }

  async addMember(groupId: number, userId: number, now: string): Promise<void> {
    if (this.#isMember(groupId, userId)) return;
    this.#data.memberships.push({ groupId, userId, joinedAt: now });
    await this.#persist();
  }

  async setInviteCode(groupId: number, inviteCode: string): Promise<void> {
    if (this.#data.groups.some((g) => g.inviteCode === inviteCode)) throw new UniqueViolation('code déjà utilisé');
    const group = this.#data.groups.find((g) => g.id === groupId);
    if (!group) return;
    group.inviteCode = inviteCode;
    await this.#persist();
  }

  async listMembers(groupId: number): Promise<User[]> {
    const ids = new Set(this.#data.memberships.filter((m) => m.groupId === groupId).map((m) => m.userId));
    return this.#data.users
      .filter((u) => ids.has(u.id))
      .map((u) => ({ id: u.id, name: u.name }))
      .sort(byName);
  }

  // ── Scores ───────────────────────────────────────────────────────────

  async insertScore(s: NewScore): Promise<StoredScore> {
    const duplicate = this.#data.scores.some(
      (x) => x.userId === s.userId && x.game === s.game && x.puzzleDate === s.puzzleDate,
    );
    if (duplicate) throw new UniqueViolation('score déjà posté');
    const record: ScoreRecord = { id: this.#data.nextIds.score++, ...s, details: { ...s.details } };
    this.#data.scores.push(record);
    await this.#persist();
    return toScore(record);
  }

  async hasScore(userId: number, game: GameId, puzzleDate: IsoDate): Promise<boolean> {
    return this.#data.scores.some((s) => s.userId === userId && s.game === game && s.puzzleDate === puzzleDate);
  }

  /** Scores des membres d'un groupe sur une période (bornes incluses). */
  async listGroupScores(groupId: number, start: IsoDate, end: IsoDate): Promise<StoredScore[]> {
    const members = new Set(this.#data.memberships.filter((m) => m.groupId === groupId).map((m) => m.userId));
    return this.#data.scores
      .filter((s) => members.has(s.userId) && s.puzzleDate >= start && s.puzzleDate <= end)
      .map(toScore);
  }

  /** Jours joués par chaque membre (sans le détail des parties), pour les séries. */
  async listPlayDates(groupId: number): Promise<PlayDate[]> {
    const scores = await this.listGroupScores(groupId, '0001-01-01', '9999-12-31');
    const days = new Map(scores.map((s) => [`${s.userId}|${s.puzzleDate}`, s]));
    return [...days.values()].map(({ userId, puzzleDate }) => ({ userId, puzzleDate }));
  }

  async listUserScores(userId: number, limit: number): Promise<StoredScore[]> {
    return this.#data.scores
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.puzzleDate.localeCompare(a.puzzleDate) || b.submittedAt.localeCompare(a.submittedAt))
      .slice(0, limit)
      .map(toScore);
  }

  /** Supprime un score seulement s'il appartient à `userId`. */
  async deleteScore(scoreId: number, userId: number): Promise<boolean> {
    const before = this.#data.scores.length;
    this.#data.scores = this.#data.scores.filter((s) => !(s.id === scoreId && s.userId === userId));
    if (this.#data.scores.length === before) return false;
    await this.#persist();
    return true;
  }
}

/**
 * Contrat d'accès aux données utilisé par les services et les routes. Deux implémentations :
 * `Store` (fichier JSON, PC du réseau local et tests) et `PgStore` (Postgres Neon, version en ligne).
 */
export type Repository = Pick<
  Store,
  | 'close'
  | 'ping'
  | 'createUser'
  | 'renameUser'
  | 'createSession'
  | 'findUserBySession'
  | 'deleteSession'
  | 'createLoginLink'
  | 'consumeLoginLink'
  | 'createGroup'
  | 'listGroupsOf'
  | 'findGroupForMember'
  | 'findGroupByInvite'
  | 'addMember'
  | 'setInviteCode'
  | 'listMembers'
  | 'insertScore'
  | 'hasScore'
  | 'listGroupScores'
  | 'listPlayDates'
  | 'listUserScores'
  | 'deleteScore'
>;
