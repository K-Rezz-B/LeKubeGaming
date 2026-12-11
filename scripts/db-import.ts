import { loadConfig } from '../src/config.ts';
import { NeonHttp, type SqlQuery } from '../src/repositories/neon-http.ts';
import { PgStore } from '../src/repositories/pg-store.ts';
import { Store } from '../src/repositories/store.ts';

/**
 * Copie un fichier de données JSON (version locale) dans la base Postgres vide de la version en ligne.
 * Usage : DATABASE_URL=… node scripts/db-import.ts data/leaderboard.json
 * Les identifiants sont conservés ; refuse d'écrire si la base contient déjà des joueurs.
 */

const file = process.argv[2];
if (!file) throw new Error('Usage : node scripts/db-import.ts <fichier.json>');
const { DATABASE_URL } = loadConfig();
if (!DATABASE_URL) throw new Error('DATABASE_URL manquante.');

const data = (await Store.open(file)).snapshot();
const pg = new PgStore(DATABASE_URL);
await pg.migrate();
const db = new NeonHttp(DATABASE_URL);
const existing = await db.query('SELECT count(*) FROM users');
if (existing[0]?.[0] !== '0') throw new Error('La base contient déjà des joueurs : import annulé.');

const q = (text: string, params: (string | number)[]): SqlQuery => ({ text, params });
const queries: SqlQuery[] = [
  ...data.users.map((u) =>
    q('INSERT INTO users (id, name, name_key, created_at) VALUES ($1, $2, $3, $4)', [
      u.id,
      u.name,
      u.nameKey,
      u.createdAt,
    ]),
  ),
  ...data.sessions.map((s) =>
    q('INSERT INTO sessions (token_hash, user_id, created_at) VALUES ($1, $2, $3)', [
      s.tokenHash,
      s.userId,
      s.createdAt,
    ]),
  ),
  ...data.loginLinks.map((l) =>
    q('INSERT INTO login_links (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
      l.tokenHash,
      l.userId,
      l.expiresAt,
    ]),
  ),
  ...data.groups.map((g) =>
    q('INSERT INTO groups (id, name, invite_code, owner_id, created_at) VALUES ($1, $2, $3, $4, $5)', [
      g.id,
      g.name,
      g.inviteCode,
      g.ownerId,
      g.createdAt,
    ]),
  ),
  ...data.memberships.map((m) =>
    q('INSERT INTO memberships (group_id, user_id, joined_at) VALUES ($1, $2, $3)', [m.groupId, m.userId, m.joinedAt]),
  ),
  ...data.scores.map((s) =>
    q(
      `INSERT INTO scores (id, user_id, game, puzzle_date, puzzle_label, value, display, details, raw_text, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)`,
      [
        s.id,
        s.userId,
        s.game,
        s.puzzleDate,
        s.puzzleLabel,
        s.value,
        s.display,
        JSON.stringify(s.details),
        s.rawText,
        s.submittedAt,
      ],
    ),
  ),
  // Les prochains identifiants repartent après ceux importés.
  ...['users', 'groups', 'scores'].map((t) =>
    q(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), GREATEST((SELECT max(id) FROM ${t}), 0) + 1, false)`, []),
  ),
];
await db.transaction(queries);
process.stdout.write(
  `Import terminé : ${data.users.length} joueurs, ${data.groups.length} groupes, ${data.scores.length} scores.\n`,
);
