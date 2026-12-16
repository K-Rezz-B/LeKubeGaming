import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { busy, errorText, h, haptic, mount, toast } from '../dom.js';
import { kube, type Mood } from '../icons.js';
import { gameChips, nameForm } from './home.js';
import { topbar } from './layout.js';

function page(ctx: Ctx, ...content: Node[]): HTMLElement[] {
  return [topbar(ctx), h('main', { class: 'center' }, h('section', { class: 'card narrow' }, ...content))];
}

/** Écran d'échec ou de page introuvable : mascotte, explication, sortie. */
export function renderProblem(ctx: Ctx, options: { mood: Mood; title: string; text: string; action?: Node }): void {
  document.title = `${options.title} · Le Kube`;
  mount(
    ctx.root,
    ...page(
      ctx,
      kube(options.mood, 96),
      h('h1', { class: 'page-title' }, options.title),
      h('p', { class: 'muted' }, options.text),
      options.action ?? h('a', { class: 'btn primary', href: '/', 'data-link': true }, 'Retour à l’accueil'),
    ),
  );
}

/** /join/:code : aperçu du groupe puis adhésion (avec création du pseudo si besoin). */
export async function renderJoin(ctx: Ctx, code: string): Promise<void> {
  mount(
    ctx.root,
    ...page(ctx, h('p', { class: 'loading' }, h('span', { class: 'spinner' }), 'Ouverture de l’invitation…')),
  );
  let group: { name: string; memberCount: number };
  try {
    ({ group } = await api.invite(code));
  } catch (err) {
    renderProblem(ctx, {
      mood: 'lost',
      title: 'Invitation introuvable',
      text: `${errorText(err)}. Demande un nouveau lien à la personne qui t’a invité.`,
    });
    return;
  }

  const join = async (): Promise<void> => {
    const { group: joined } = await api.join(code);
    await ctx.refreshMe();
    haptic('success');
    toast(`Bienvenue dans « ${joined.name} »`);
    ctx.navigate(`/g/${joined.id}`, { replace: true });
  };

  document.title = `Rejoindre ${group.name} · Le Kube`;
  const me = ctx.me;
  const intro = [
    h('p', { class: 'eyebrow' }, 'Invitation'),
    h('h1', { class: 'page-title' }, `Rejoins « ${group.name} »`),
    h(
      'p',
      { class: 'muted' },
      `${group.memberCount} joueur${group.memberCount > 1 ? 's' : ''} déjà dans le groupe. Les points se comptent sur ces jeux :`,
    ),
    gameChips(ctx),
  ];

  if (me) {
    const error = h('p', { class: 'form-error', role: 'alert' });
    const button = h(
      'button',
      { class: 'btn primary block lg', type: 'button' },
      `Rejoindre en tant que ${me.user.name}`,
    );
    button.addEventListener('click', async () => {
      const restore = busy(button, 'Arrivée dans le groupe…');
      error.textContent = '';
      try {
        await join();
      } catch (err) {
        error.textContent = errorText(err);
        restore();
      }
    });
    mount(ctx.root, ...page(ctx, ...intro, error, button));
    return;
  }

  mount(
    ctx.root,
    ...page(
      ctx,
      ...intro,
      nameForm('Rejoindre le groupe', join),
      h(
        'p',
        { class: 'hint' },
        'Déjà inscrit sur un autre appareil ? Là-bas, ouvre ton menu puis « Connecter un autre appareil », et ouvre le lien obtenu ici.',
      ),
    ),
  );
}

/** /login/:token : échange le lien à usage unique contre une session. */
export async function renderLogin(ctx: Ctx, token: string): Promise<void> {
  // Retire le jeton de l'URL et de l'historique tout de suite.
  history.replaceState(null, '', '/');
  mount(ctx.root, ...page(ctx, h('p', { class: 'loading' }, h('span', { class: 'spinner' }), 'Connexion…')));
  try {
    const { user } = await api.login(token);
    await ctx.refreshMe();
    haptic('success');
    toast(`Connecté en tant que ${user.name}`);
    ctx.navigate('/', { replace: true });
  } catch (err) {
    renderProblem(ctx, {
      mood: 'worried',
      title: 'Connexion impossible',
      text: `${errorText(err)}. Sur ton appareil déjà connecté, ouvre ton menu puis « Connecter un autre appareil » pour obtenir un nouveau lien.`,
    });
  }
}

/** Groupe inexistant, ou dont le joueur n'est pas membre. */
export function renderGroupNotFound(ctx: Ctx): void {
  renderProblem(ctx, {
    mood: 'lost',
    title: 'Groupe introuvable',
    text: 'Ce groupe n’existe pas ou tu n’en fais pas partie. Pour le rejoindre, demande le lien d’invitation à un membre.',
  });
}
