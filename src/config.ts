import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const ConfigSchema = z.object({
  /**
   * 0.0.0.0 = joignable par les autres postes du réseau local (le but de l'app).
   * Mettre 127.0.0.1 pour la réserver à ce PC.
   */
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Fichier JSON des données (créé au premier enregistrement). */
  DATA_FILE: z.string().trim().min(1).default('./data/leaderboard.json'),
  APP_TIMEZONE: z
    .string()
    .trim()
    .default('Europe/Paris')
    .refine(isValidTimeZone, { error: 'fuseau horaire IANA inconnu (ex. Europe/Paris)' }),
  /**
   * Base Postgres (Neon) de la version en ligne. Absente = fichier JSON `DATA_FILE` (usage sur le réseau local).
   * Secret : ne jamais la journaliser.
   */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  /** true uniquement derrière un reverse proxy HTTPS (cookie de session en Secure). */
  TRUST_PROXY: z.stringbool().default(false),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

export type Config = z.infer<typeof ConfigSchema>;

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/** Valide l'environnement une seule fois, au démarrage. Échoue avec un message explicite. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(`Configuration invalide :\n${z.prettifyError(result.error)}`, {
      cause: result.error,
    });
  }
  return result.data;
}
