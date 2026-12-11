import type { Game, GameId, Me } from './api.js';

/** État partagé de l'application, passé à chaque vue. */
export interface Ctx {
  root: HTMLElement;
  games: Game[];
  me: Me | null;
  navigate(path: string, options?: { replace?: boolean }): void;
  refreshMe(): Promise<Me | null>;
}

export function gameById(ctx: Ctx, id: GameId): Game | undefined {
  return ctx.games.find((g) => g.id === id);
}

const LAST_GROUP_KEY = 'lkg:lastGroup';

export function rememberGroup(groupId: number): void {
  try {
    localStorage.setItem(LAST_GROUP_KEY, String(groupId));
  } catch {
    // Stockage indisponible (navigation privée) : on retombera sur le premier groupe.
  }
}

export function lastGroup(): number | null {
  try {
    const value = Number(localStorage.getItem(LAST_GROUP_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
