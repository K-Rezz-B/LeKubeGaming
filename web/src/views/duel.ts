import type { Duel, Profile } from '../api.js';
import type { Ctx } from '../context.js';
import { h, haptic } from '../dom.js';
import { svg } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { playerPicker } from './picker.js';
import { playerLink, plural } from './players.js';

/** Barre à deux camps : largeurs en attributs SVG (la CSP interdit les styles en ligne). */
function duelBar({ wins, losses, ties }: Duel): SVGElement {
  const total = Math.max(wins + losses + ties, 1);
  const pct = (n: number): string => `${(100 * n) / total}%`;
  const bar = svg('svg', { class: 'duel-bar', width: '100%', height: 8, 'aria-hidden': 'true' });
  bar.append(
    svg('rect', { x: 0, width: pct(wins), height: 8, class: 'mine' }),
    svg('rect', { x: pct(wins), width: pct(ties), height: 8, class: 'tie' }),
    svg('rect', { x: pct(wins + ties), width: pct(losses), height: 8, class: 'theirs' }),
  );
  return bar;
}

function duelResult(ctx: Ctx, groupId: number, profile: Profile, duel: Duel): HTMLElement {
  const { opponent, wins, losses, ties } = duel;
  const games = ctx.games.flatMap((game) => {
    const tally = duel.perGame[game.id];
    return tally ? [{ game, tally }] : [];
  });
  if (games.length === 0) {
    return emptyState({
      mood: 'sleep',
      title: 'Jamais joué le même jour',
      text: `${profile.player.name} et ${opponent.name} n’ont encore aucun jeu en commun à comparer.`,
      compact: true,
    });
  }
  const side = (value: number, other: number): HTMLElement =>
    h('span', { class: value > other ? 'n ahead' : 'n' }, value);
  return h(
    'div',
    null,
    h(
      'p',
      { class: 'duel-score' },
      side(wins, losses),
      h('span', { class: 'muted small' }, ties === 0 ? 'aucune égalité' : plural(ties, 'égalité')),
      side(losses, wins),
    ),
    duelBar(duel),
    h(
      'ul',
      { class: 'duel-games' },
      games.map(({ game, tally }) =>
        h(
          'li',
          null,
          side(tally.wins, tally.losses),
          h('span', { class: 'duel-game' }, gameMark(game.id, 'sm'), game.name),
          side(tally.losses, tally.wins),
        ),
      ),
    ),
    h(
      'p',
      { class: 'scoring' },
      'Un point par jeu joué le même jour par les deux. Voir le profil de ',
      playerLink(groupId, opponent),
    ),
  );
}

/** Carte « Face-à-face » : moi d'abord, sinon l'adversaire le plus rencontré ; le choix est gardé dans l'URL. */
export function duelCard(ctx: Ctx, groupId: number, profile: Profile): HTMLElement {
  const byId = (id: number): Duel | undefined => profile.duels.find((d) => d.opponent.id === id);
  const wanted = Number(new URLSearchParams(location.search).get('contre'));
  const first = byId(wanted) ?? byId(ctx.me?.user.id ?? 0) ?? profile.duels[0];
  const body = h('div', { class: 'duel-body' });

  const show = (duel: Duel): void => {
    const picker = playerPicker(ctx, {
      members: profile.duels.map((d) => d.opponent),
      selected: duel.opponent,
      label: 'Adversaire',
      className: 'right',
      onPick: (id) => {
        const next = byId(id);
        if (!next) return;
        haptic('light');
        history.replaceState(null, '', `${location.pathname}?contre=${id}`);
        show(next);
        body.querySelector<HTMLElement>('.player-menu > summary')?.focus();
      },
    });
    body.replaceChildren(
      h('div', { class: 'duel-sides' }, h('span', { class: 'player-name' }, profile.player.name), picker),
      duelResult(ctx, groupId, profile, duel),
    );
  };

  if (first) show(first);
  else {
    body.append(
      emptyState({
        mood: 'idle',
        title: 'Personne à affronter',
        text: 'Le face-à-face s’ouvre dès que quelqu’un d’autre rejoint le groupe.',
        compact: true,
      }),
    );
  }
  return h('section', { class: 'card duel' }, h('div', { class: 'card-head' }, h('h2', null, 'Face-à-face')), body);
}
