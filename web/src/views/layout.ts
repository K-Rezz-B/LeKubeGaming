import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { copyText, errorText, h, openDialog, toast } from '../dom.js';

export function brand(): HTMLElement {
  return h(
    'a',
    { class: 'brand', href: '/', 'data-link': true },
    h('img', { src: '/favicon.svg', alt: '', width: 28, height: 28 }),
    h('span', null, 'Le Kube ', h('b', null, 'Gaming')),
  );
}

/** Barre du haut : logo, sélecteur de groupe, menu du joueur. */
export function topbar(ctx: Ctx, activeGroupId: number | null = null): HTMLElement {
  const me = ctx.me;
  const bar = h('header', { class: 'topbar' }, brand());
  if (!me) return bar;

  if (me.groups.length > 0) {
    const select = h(
      'select',
      {
        class: 'group-select',
        'aria-label': 'Groupe',
        onchange: () => {
          if (select.value === 'new') {
            select.value = String(activeGroupId ?? '');
            openCreateGroupDialog(ctx);
          } else {
            ctx.navigate(`/g/${select.value}`);
          }
        },
      },
      me.groups.map((g) =>
        h('option', { value: g.id, selected: g.id === activeGroupId }, `${g.name} · ${g.memberCount} 👥`),
      ),
      h('option', { value: 'new' }, '➕ Nouveau groupe…'),
    );
    bar.append(select);
  }

  const menu = h(
    'details',
    { class: 'menu' },
    h(
      'summary',
      null,
      h('span', { class: 'avatar' }, me.user.name.charAt(0).toUpperCase()),
      h('span', { class: 'menu-name' }, me.user.name),
    ),
    h(
      'div',
      { class: 'menu-panel' },
      h(
        'button',
        {
          onclick: () => {
            menu.open = false;
            void openLoginLinkDialog();
          },
        },
        '📱 Connecter un autre appareil',
      ),
      h(
        'button',
        {
          onclick: () => {
            menu.open = false;
            openCreateGroupDialog(ctx);
          },
        },
        '➕ Créer un groupe',
      ),
      h(
        'button',
        {
          class: 'danger',
          onclick: async () => {
            if (
              !confirm(
                'Se déconnecter de cet appareil ?\nSans lien de connexion, tu ne pourras pas récupérer ce pseudo.',
              )
            )
              return;
            await api.logout();
            await ctx.refreshMe();
            ctx.navigate('/');
          },
        },
        '🚪 Se déconnecter',
      ),
    ),
  );
  bar.append(h('div', { class: 'spacer' }), menu);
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
  const button = h('button', { class: 'primary', type: 'submit' }, 'Créer le groupe');
  const form = h('form', { class: 'stack' }, h('label', null, 'Nom du groupe', input), button, error);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    error.textContent = '';
    try {
      const { group } = await api.createGroup(input.value);
      await ctx.refreshMe();
      onDone?.();
      toast(`Groupe « ${group.name} » créé. Partage le lien d’invitation !`);
      ctx.navigate(`/g/${group.id}`);
    } catch (err) {
      error.textContent = errorText(err);
    } finally {
      button.disabled = false;
    }
  });
  return form;
}

export function openCreateGroupDialog(ctx: Ctx): void {
  const dialog = openDialog(
    'Nouveau groupe',
    h('p', { class: 'muted' }, 'Tes scores apparaîtront dans tous tes groupes.'),
    groupForm(ctx, () => dialog.close()),
  );
}

async function openLoginLinkDialog(): Promise<void> {
  try {
    const { token, expiresAt } = await api.createLoginLink();
    const url = `${location.origin}/login/${token}`;
    const input = h('input', { readonly: true, value: url, class: 'mono' });
    const until = new Date(expiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    openDialog(
      'Connecter un autre appareil',
      h(
        'p',
        null,
        'Ouvre ce lien sur ton téléphone ou ton autre ordinateur pour y retrouver ton pseudo et tes scores.',
      ),
      h(
        'div',
        { class: 'copy-row' },
        input,
        h('button', { class: 'primary', onclick: () => copyText(url, input) }, 'Copier'),
      ),
      h(
        'p',
        { class: 'muted small' },
        `⚠️ Usage unique, valable jusqu’à ${until}. Ne le partage avec personne : il donne accès à ton compte.`,
      ),
    );
  } catch (err) {
    toast(errorText(err), 'error');
  }
}
