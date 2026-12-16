import type { User } from '../api.js';
import type { Ctx } from '../context.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { dismissable } from './layout.js';
import { youTag } from './players.js';

export interface PickerOptions {
  members: User[];
  selected: User;
  /** Ce que le menu choisit, pour les lecteurs d'écran (« Adversaire »). */
  label: string;
  /** `right` : le menu s'ouvre aligné à droite. */
  className?: 'right' | 'title';
  onPick: (id: number) => void;
}

/** Choix d'un joueur du groupe dans un menu. */
export function playerPicker(ctx: Ctx, options: PickerOptions): HTMLElement {
  const { members, selected, className = '' } = options;
  const menu: HTMLDetailsElement = dismissable(
    h(
      'details',
      { class: `menu player-menu ${className}` },
      h(
        'summary',
        { 'aria-label': `${options.label} : ${selected.name}. Changer de joueur` },
        h('span', { class: 'avatar' }, selected.name.charAt(0).toUpperCase()),
        h('span', { class: 'player-name' }, selected.name),
        icon('down', 16),
      ),
      h(
        'div',
        { class: className === 'right' ? 'menu-panel scroll right' : 'menu-panel scroll', role: 'menu' },
        members.map((m) =>
          h(
            'button',
            {
              class: m.id === selected.id ? 'menu-item current' : 'menu-item',
              type: 'button',
              role: 'menuitem',
              'aria-current': m.id === selected.id ? 'true' : null,
              onclick: () => {
                menu.open = false;
                if (m.id !== selected.id) options.onPick(m.id);
              },
            },
            h('span', { class: 'avatar sm' }, m.name.charAt(0).toUpperCase()),
            h('span', { class: 'menu-item-text' }, m.name),
            youTag(ctx, m.id),
          ),
        ),
      ),
    ),
  );
  return menu;
}
