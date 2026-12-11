import { networkInterfaces } from 'node:os';
import { buildApp } from './build-app.ts';
import { ConfigError, loadConfig, type Config } from './config.ts';
import { PgStore } from './repositories/pg-store.ts';
import { DataFileError, Store, type Repository } from './repositories/store.ts';

/** Arrête le processus avec un message lisible (avant que le logger n'existe). */
function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) fail(err.message);
    throw err;
  }
}

async function openStoreOrExit(file: string): Promise<Store> {
  try {
    return await Store.open(file);
  } catch (err) {
    if (err instanceof DataFileError) fail(`${err.message}\nCorrige ou déplace ce fichier (il n'a pas été modifié).`);
    throw err;
  }
}

/** Adresses à donner aux collègues : IPv4 de ce PC sur le réseau local. */
function shareUrls(host: string, port: number): string[] {
  if (host !== '0.0.0.0') return [`http://${host}:${port}`];
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a !== undefined && a.family === 'IPv4' && !a.internal)
    .map((a) => `http://${a?.address}:${port}`);
  return [`http://localhost:${port}`, ...lan];
}

const config = loadConfigOrExit();
const store: Repository = config.DATABASE_URL
  ? new PgStore(config.DATABASE_URL)
  : await openStoreOrExit(config.DATA_FILE);
const app = await buildApp({ config, store, clock: () => new Date() });

let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'arrêt en cours');
  try {
    await app.close();
  } finally {
    await store.close();
  }
}

process.once('SIGINT', (signal) => void shutdown(signal));
process.once('SIGTERM', (signal) => void shutdown(signal));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(
    {
      urls: shareUrls(config.HOST, config.PORT),
      storage: config.DATABASE_URL ? 'postgres' : config.DATA_FILE,
      timezone: config.APP_TIMEZONE,
    },
    'leaderboard démarré',
  );
} catch (err) {
  app.log.fatal({ err }, 'démarrage impossible');
  await store.close();
  process.exit(1);
}
