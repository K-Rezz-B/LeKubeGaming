import type { User } from '../api.js';
import type { Ctx } from '../context.js';
import { formatShort, h } from '../dom.js';
import { icon } from '../icons.js';

/** Éléments communs à tout ce qui affiche un joueur. */

export const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;

export const profilePath = (groupId: number, playerId: number): string => `/g/${groupId}/joueur/${playerId}`;

/** Pseudo cliquable : ouvre le profil du joueur. */
export function playerLink(groupId: number, player: User): HTMLElement {
  return h('a', { class: 'player-link', href: profilePath(groupId, player.id), 'data-link': true }, player.name);
}

export function youTag(ctx: Ctx, playerId: number): HTMLElement | null {
  return playerId === ctx.me?.user.id ? h('span', { class: 'you' }, 'toi') : null;
}

/** En dessous, la série n'est pas encore affichée au classement. */
const STREAK_MIN = 3;

export function streakTag(days: number | undefined): HTMLElement | null {
  if (days === undefined || days < STREAK_MIN) return null;
  return h(
    'span',
    { class: 'streak', title: `Série de ${days} jours` },
    icon('flame', 14),
    h('span', { class: 'sr-only' }, 'Série de '),
    days,
    h('span', { class: 'sr-only' }, ' jours'),
  );
}

/** « 12 nov. », avec l'année quand ce n'est pas celle en cours. */
export function shortDate(iso: string, today: string): string {
  const year = iso.slice(0, 4);
  return year === today.slice(0, 4) ? formatShort(iso) : `${formatShort(iso)} ${year}`;
}
