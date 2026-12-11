import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { errorText, h, mount, toast } from '../dom.js';
import { gameChips, nameForm } from './home.js';
import { brand } from './layout.js';

function page(...content: Node[]): HTMLElement {
  return h('main', { class: 'center' }, h('section', { class: 'card hero' }, brand(), ...content));
}

function failure(ctx: Ctx, title: string, message: string): void {
  mount(
    ctx.root,
    page(
      h('h1', null, title),
      h('p', { class: 'muted' }, message),
      h('a', { class: 'button primary', href: '/', 'data-link': true }, 'Retour à l’accueil'),
    ),
  );
}

/** /join/:code — aperçu du groupe puis adhésion (avec création du pseudo si besoin). */
export async function renderJoin(ctx: Ctx, code: string): Promise<void> {
  let group: { name: string; memberCount: number };
  try {
    ({ group } = await api.invite(code));
  } catch (err) {
    failure(
      ctx,
      'Lien d’invitation invalide',
      `${errorText(err)} Demande un nouveau lien à la personne qui t’a invité·e.`,
    );
    return;
  }

  const join = async (): Promise<void> => {
    const { group: joined } = await api.join(code);
    await ctx.refreshMe();
    toast(`Bienvenue dans « ${joined.name} » !`);
    ctx.navigate(`/g/${joined.id}`, { replace: true });
  };

  const me = ctx.me;
  const intro = [
    h('p', { class: 'eyebrow' }, 'Invitation'),
    h('h1', null, `Rejoins « ${group.name} »`),
    h('p', { class: 'muted' }, `${group.memberCount} joueur${group.memberCount > 1 ? 's' : ''} déjà dans le groupe.`),
    gameChips(ctx),
  ];

  if (me) {
    const error = h('p', { class: 'form-error', role: 'alert' });
    const button = h(
      'button',
      {
        class: 'primary',
        onclick: async () => {
          button.disabled = true;
          try {
            await join();
          } catch (err) {
            error.textContent = errorText(err);
            button.disabled = false;
          }
        },
      },
      `Rejoindre en tant que ${me.user.name}`,
    );
    mount(ctx.root, page(...intro, button, error));
    return;
  }

  mount(
    ctx.root,
    page(
      ...intro,
      nameForm('Rejoindre le groupe', join),
      h(
        'p',
        { class: 'muted small' },
        'Déjà inscrit·e sur un autre appareil ? Sur celui-ci, ouvre le menu → « Connecter un autre appareil », puis ouvre le lien obtenu ici.',
      ),
    ),
  );
}

/** /login/:token — échange le lien à usage unique contre une session. */
export async function renderLogin(ctx: Ctx, token: string): Promise<void> {
  // Retire le jeton de l'URL et de l'historique tout de suite.
  history.replaceState(null, '', '/');
  mount(ctx.root, page(h('p', { class: 'muted' }, 'Connexion…')));
  try {
    const { user } = await api.login(token);
    await ctx.refreshMe();
    toast(`Connecté·e en tant que ${user.name}`);
    ctx.navigate('/', { replace: true });
  } catch (err) {
    failure(ctx, 'Connexion impossible', errorText(err));
  }
}
