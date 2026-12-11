/**
 * Client minimal du point d'accès HTTP de Neon (`https://<hôte>/sql`) : une requête = un appel `fetch`,
 * sans connexion persistante, adapté aux fonctions serverless de Vercel. Évite une dépendance de plus.
 * Les valeurs reviennent en texte brut (`Neon-Raw-Text-Output`) : c'est le PgStore qui les convertit.
 */

export type SqlParam = string | number | boolean | null;
export type SqlRow = (string | null)[];

export interface SqlQuery {
  text: string;
  params?: SqlParam[];
}

/** Erreur renvoyée par Postgres (code SQLSTATE, ex. 23505 = violation d'unicité). */
export class SqlError extends Error {
  override readonly name = 'SqlError';
  readonly code: string | undefined;

  constructor(message: string, code: string | undefined) {
    super(message);
    this.code = code;
  }
}

interface NeonResult {
  rows: SqlRow[];
}

/** Large : une base Neon endormie met quelques secondes à se réveiller. */
const TIMEOUT_MS = 20_000;

export class NeonHttp {
  readonly #connectionString: string;
  readonly #endpoint: string;

  constructor(connectionString: string) {
    const url = new URL(connectionString);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
      throw new Error('DATABASE_URL doit être une adresse postgres://');
    }
    this.#connectionString = connectionString;
    // Même point d'accès que le pilote officiel : « ep-xxx.région » devient « api.région ».
    this.#endpoint = `https://${url.hostname.replace(/^[^.]+\./, 'api.')}/sql`;
  }

  async #post(body: unknown, extraHeaders: Record<string, string> = {}): Promise<unknown> {
    const res = await fetch(this.#endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'neon-connection-string': this.#connectionString,
        'neon-raw-text-output': 'true',
        'neon-array-mode': 'true',
        ...extraHeaders,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const payload = typeof json === 'object' && json !== null ? (json as { message?: unknown; code?: unknown }) : {};
      const message = typeof payload.message === 'string' ? payload.message : `HTTP ${res.status}`;
      throw new SqlError(message, typeof payload.code === 'string' ? payload.code : undefined);
    }
    return json;
  }

  /** Exécute une requête et renvoie ses lignes (tableaux de valeurs texte). */
  async query(text: string, params: SqlParam[] = []): Promise<SqlRow[]> {
    const json = (await this.#post({ query: text, params })) as NeonResult;
    return json.rows;
  }

  /** Exécute plusieurs requêtes dans une seule transaction (tout ou rien). */
  async transaction(queries: SqlQuery[]): Promise<SqlRow[][]> {
    const json = (await this.#post(
      { queries: queries.map((q) => ({ query: q.text, params: q.params ?? [] })) },
      { 'neon-batch-isolation-level': 'ReadCommitted', 'neon-batch-read-only': 'false' },
    )) as { results: NeonResult[] };
    return json.results.map((r) => r.rows);
  }
}
