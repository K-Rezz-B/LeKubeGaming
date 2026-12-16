import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { busy, confirmDialog, copyText, errorText, h, openDialog, toast } from '../dom.js';
import { icon, type IconName } from '../icons.js';
import { themeToggle } from '../ui.js';
import { profilePath } from './players.js';

/** Marque plate : un cube isométrique (trois faces) + le nom. */
function cubeMark(): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'brand-mark');
  const faces: [string, string][] = [
    ['M12 2.5 21 7.5 12 12.5 3 7.5Z', 'top'],
    ['M3 7.5 12 12.5v9L3 16.5Z', 'left'],
    ['M21 7.5 12 12.5v9l9-5Z', 'right'],
  ];
  for (const [d, cls] of faces) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', cls);
    svg.append(path);
  }
  return svg;
}

export function brand(): HTMLElement {
  return h('a', { class: 'brand', href: '/', 'data-link': true }, cubeMark(), h('span', null, 'Le Kube'));
}

/** Ferme un menu <details> quand on clique ailleurs ou qu'on appuie sur Échap. */
export function dismissable(menu: HTMLDetailsElement): HTMLDetailsElement {
  const onDoc = (event: Event): void => {
    if (!menu.isConnected) {
      document.removeEventListener('click', onDoc);
      return;
    }
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  };
  document.addEventListener('click', onDoc);
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  });
  return menu;
}

function menuItem(label: string, iconName: IconName, run: () => void, danger = false): HTMLElement {
  return h(
    'button',
    { class: danger ? 'menu-item danger' : 'menu-item', type: 'button', role: 'menuitem', onclick: run },
    icon(iconName, 16),
    h('span', { class: 'menu-item-text' }, label),
  );
}

export type GroupPage = 'board' | 'records' | 'week';

const GROUP_PAGES: Readonly<Record<GroupPage, { label: string; suffix: string }>> = {
  board: { label: 'Classement', suffix: '' },
  records: { label: 'Records', suffix: '/records' },
  week: { label: 'Semaine', suffix: '/semaine' },
};

function groupNav(groupId: number, current: GroupPage | null): HTMLElement {
  const link = (page: GroupPage): HTMLElement =>
    h(
      'a',
      {
        href: `/g/${groupId}${GROUP_PAGES[page].suffix}`,
        'data-link': true,
        'aria-current': page === current ? 'page' : null,
      },
      GROUP_PAGES[page].label,
    );
  return h('nav', { class: 'topnav', 'aria-label': 'Pages du groupe' }, link('board'), link('records'), link('week'));
}

/** Barre du haut : marque, sélecteur de groupe, pages du groupe (null = hors menu, ex. un profil), thème, joueur. */
export function topbar(ctx: Ctx, activeGroupId: number | null = null, page: GroupPage | null = 'board'): HTMLElement {
  const me = ctx.me;
  const left = h('div', { class: 'topbar-left' }, brand());
  const right = h('div', { class: 'topbar-right' }, themeToggle());
  const bar = h('header', { class: 'topbar' }, h('div', { class: 'topbar-inner' }, left, right));
  if (!me) return bar;

  if (me.groups.length > 0) {
    const active = me.groups.find((g) => g.id === activeGroupId);
    const groupMenu: HTMLDetailsElement = dismissable(
      h(
        'details',
        { class: 'menu group-menu' },
        h(
          'summary',
          { 'aria-label': 'Changer de groupe' },
          h('span', { class: 'sep', 'aria-hidden': 'true' }, '/'),
          h('span', { class: 'group-name' }, active?.name ?? 'Groupes'),
          icon('down', 16),
        ),
        h(
          'div',
          { class: 'menu-panel', role: 'menu' },
          h('p', { class: 'menu-label' }, 'Tes groupes'),
          me.groups.map((g) =>
            h(
              'a',
              {
                class: g.id === activeGroupId ? 'menu-item current' : 'menu-item',
                // Changer de groupe garde la page ouverte.
                href: `/g/${g.id}${page ? GROUP_PAGES[page].suffix : ''}`,
                'data-link': true,
                role: 'menuitem',
                'aria-current': g.id === activeGroupId ? 'page' : null,
                onclick: () => (groupMenu.open = false),
              },
              icon('users', 16),
              h('span', { class: 'menu-item-text' }, g.name),
              h('span', { class: 'meta' }, `${g.memberCount}`),
            ),
          ),
          h('hr'),
          menuItem('Créer un groupe', 'plus', () => {
            groupMenu.open = false;
            openCreateGroupDialog(ctx);
          }),
        ),
      ),
    );
    left.append(groupMenu);
    if (active) left.after(groupNav(active.id, page));
  }

  const profileGroup = activeGroupId ?? me.groups[0]?.id;
  const userMenu: HTMLDetailsElement = dismissable(
    h(
      'details',
      { class: 'menu user-menu' },
      h(
        'summary',
        { 'aria-label': `Menu de ${me.user.name}` },
        h('span', { class: 'avatar' }, me.user.name.charAt(0).toUpperCase()),
        h('span', { class: 'menu-name' }, me.user.name),
      ),
      h(
        'div',
        { class: 'menu-panel right', role: 'menu' },
        h('p', { class: 'menu-label' }, `Connecté en tant que ${me.user.name}`),
        profileGroup === undefined
          ? null
          : menuItem('Mon profil', 'user', () => {
              userMenu.open = false;
              ctx.navigate(profilePath(profileGroup, me.user.id));
            }),
        menuItem('Changer de pseudo', 'edit', () => {
          userMenu.open = false;
          openRenameDialog(ctx, me.user.name);
        }),
        menuItem('Connecter un autre appareil', 'device', () => {
          userMenu.open = false;
          void openLoginLinkDialog();
        }),
        menuItem('Créer un groupe', 'plus', () => {
          userMenu.open = false;
          openCreateGroupDialog(ctx);
        }),
        h('hr'),
        menuItem(
          'Se déconnecter',
          'logout',
          async () => {
            userMenu.open = false;
            const ok = await confirmDialog({
              title: 'Se déconnecter de cet appareil ?',
              body: `Sans un autre appareil connecté ou un lien de connexion, tu ne pourras plus retrouver le pseudo « ${me.user.name} » ni ses scores.`,
              confirm: 'Se déconnecter',
              danger: true,
            });
            if (!ok) return;
            try {
              await api.logout();
              await ctx.refreshMe();
              toast('Déconnecté de cet appareil', 'info');
              ctx.navigate('/');
            } catch (err) {
              toast(errorText(err), 'error');
            }
          },
          true,
        ),
      ),
    ),
  );
  right.append(userMenu);
  return bar;
}

export function groupForm(ctx: Ctx, onDone?: () => void): HTMLFormElement {
  const input = h('input', {
    name: 'name',
    required: true,
    maxlength: 40,
    placeholder: 'Ex. Le Kube',
    autocomplete: 'off',
  });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { class: 'btn primary block', type: 'submit' }, 'Créer le groupe');
  const form = h(
    'form',
    { class: 'stack' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nom du groupe'), input),
    error,
    button,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const restore = busy(button, 'Création…');
    error.textContent = '';
    try {
      const { group } = await api.createGroup(input.value);
      await ctx.refreshMe();
      onDone?.();
      toast(`Groupe « ${group.name} » créé · envoie le lien d’invitation à ta bande`);
      ctx.navigate(`/g/${group.id}`);
    } catch (err) {
      error.textContent = errorText(err);
      input.focus();
      restore();
    }
  });
  return form;
}

export function openCreateGroupDialog(ctx: Ctx): void {
  const dialog = openDialog(
    'Nouveau groupe',
    h('p', { class: 'dialog-text' }, 'Tes scores comptent dans tous tes groupes : rien à reposter.'),
    groupForm(ctx, () => dialog.close()),
  );
  dialog.querySelector('input')?.focus();
}

function openRenameDialog(ctx: Ctx, current: string): void {
  const input = h('input', {
    name: 'name',
    required: true,
    minlength: 2,
    maxlength: 24,
    value: current,
    autocomplete: 'nickname',
    spellcheck: 'false',
  });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { class: 'btn primary block', type: 'submit' }, 'Enregistrer');
  const form = h(
    'form',
    { class: 'stack' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nouveau pseudo'), input),
    error,
    button,
  );
  const dialog = openDialog(
    'Changer de pseudo',
    h('p', { class: 'dialog-text' }, 'Tes scores et tes groupes te suivent : seul le nom affiché change.'),
    form,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (name === current) {
      dialog.close();
      return;
    }
    const restore = busy(button, 'Enregistrement…');
    error.textContent = '';
    try {
      const { user } = await api.rename(name);
      await ctx.refreshMe();
      dialog.close();
      toast(`Tu t’appelles maintenant ${user.name}`);
      ctx.navigate(location.pathname + location.search, { replace: true });
    } catch (err) {
      error.textContent = errorText(err);
      input.focus();
      restore();
    }
  });
  input.focus();
  input.select();
}

async function openLoginLinkDialog(): Promise<void> {
  let token: string;
  let expiresAt: string;
  try {
    ({ token, expiresAt } = await api.createLoginLink());
  } catch (err) {
    toast(errorText(err), 'error');
    return;
  }
  const url = `${location.origin}/login/${token}`;
  const input = h('input', { readonly: true, value: url, class: 'mono', 'aria-label': 'Lien de connexion' });
  const until = new Date(expiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const copy = h('button', { class: 'btn primary', type: 'button' }, icon('copy', 16), 'Copier');
  copy.addEventListener('click', () => void copyText(url, input, copy));
  openDialog(
    'Connecter un autre appareil',
    h(
      'p',
      { class: 'dialog-text' },
      'Ouvre ce lien sur ton téléphone ou ton autre ordinateur pour y retrouver ton pseudo et tes scores.',
    ),
    h('div', { class: 'copy-row' }, input, copy),
    h(
      'p',
      { class: 'note warn' },
      icon('alert', 16),
      h('span', null, `Usage unique, valable jusqu’à ${until}. Ne l’envoie à personne : il donne accès à ton compte.`),
    ),
  );
}
