import { createHash, randomBytes } from 'node:crypto';
import { AppError, conflict, unauthorized } from '../domain/errors.ts';
import { UniqueViolation, type Repository, type User } from '../repositories/store.ts';

/**
 * Identification sans mot de passe : un pseudo + un jeton de session aléatoire (256 bits)
 * posé en cookie HttpOnly. Seul le hash SHA-256 du jeton est stocké en base.
 */

export const SESSION_COOKIE = 'lkg_session';
export const SESSION_MAX_AGE_S = 400 * 24 * 3600; // plafond des navigateurs
export const LOGIN_LINK_TTL_MS = 60 * 60 * 1000;

export const newToken = (): string => randomBytes(32).toString('base64url');

export const newInviteCode = (): string => randomBytes(9).toString('base64url');

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Clé d'unicité d'un pseudo : insensible à la casse et aux variantes Unicode. */
export const nameKey = (name: string): string => name.normalize('NFKC').toLocaleLowerCase('fr');

export async function registerUser(store: Repository, name: string, now: Date): Promise<{ user: User; token: string }> {
  let user: User;
  try {
    user = await store.createUser(name, nameKey(name), now.toISOString());
  } catch (err) {
    if (err instanceof UniqueViolation) {
      throw conflict(
        `Le pseudo « ${name} » est déjà pris. Si c'est toi, génère un lien de connexion depuis ton autre appareil.`,
      );
    }
    throw err;
  }
  return { user, token: await openSession(store, user.id, now) };
}

/** Change le pseudo du joueur connecté ; scores, groupes et sessions restent attachés à son id. */
export async function renameUser(store: Repository, user: User, name: string): Promise<User> {
  if (name === user.name) return user;
  try {
    const renamed = await store.renameUser(user.id, name, nameKey(name));
    if (!renamed) throw unauthorized();
    return renamed;
  } catch (err) {
    if (err instanceof UniqueViolation) throw conflict(`Le pseudo « ${name} » est déjà pris.`);
    throw err;
  }
}

export async function openSession(store: Repository, userId: number, now: Date): Promise<string> {
  const token = newToken();
  await store.createSession(hashToken(token), userId, now.toISOString());
  return token;
}

export async function requireUser(store: Repository, token: string | undefined): Promise<User> {
  const user = token ? await store.findUserBySession(hashToken(token)) : null;
  if (!user) throw unauthorized();
  return user;
}

export async function createLoginLink(
  store: Repository,
  userId: number,
  now: Date,
): Promise<{ token: string; expiresAt: string }> {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + LOGIN_LINK_TTL_MS).toISOString();
  await store.createLoginLink(hashToken(token), userId, expiresAt, now.toISOString());
  return { token, expiresAt };
}

/** Échange un lien de connexion (usage unique) contre une nouvelle session. */
export async function redeemLoginLink(
  store: Repository,
  linkToken: string,
  now: Date,
): Promise<{ user: User; token: string }> {
  const user = await store.consumeLoginLink(hashToken(linkToken), now.toISOString());
  if (!user) {
    throw new AppError(410, 'link_expired', 'Ce lien de connexion a déjà servi ou a expiré. Génères-en un nouveau.');
  }
  return { user, token: await openSession(store, user.id, now) };
}
