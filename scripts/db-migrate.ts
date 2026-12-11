import { loadConfig } from '../src/config.ts';
import { PgStore } from '../src/repositories/pg-store.ts';

/** Crée les tables manquantes dans la base Postgres (lancé par le build de Vercel). Sans DATABASE_URL : rien. */

const { DATABASE_URL } = loadConfig();
if (!DATABASE_URL) {
  process.stdout.write('DATABASE_URL absente : pas de migration (stockage fichier JSON).\n');
} else {
  await new PgStore(DATABASE_URL).migrate();
  process.stdout.write('Tables à jour.\n');
}
