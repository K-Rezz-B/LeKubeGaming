import { api } from './api.js';
import { lastGroup, type Ctx } from './context.js';
import { errorText, h, mount } from './dom.js';
import { kube } from './icons.js';
import { applyTheme, storedTheme, watchConnection } from './ui.js';
import { renderJoin, renderLogin, renderProblem } from './views/access.js';
import { renderDashboard } from './views/dashboard.js';
import { renderFirstGroup, renderWelcome } from './views/home.js';
import { renderProfile } from './views/profile.js';
import { renderRecords } from './views/records.js';
import { renderWeek } from './views/week.js';

// Thème appliqué avant tout rendu (le CSS par défaut est sombre).
applyTheme(storedTheme());
document.documentElement.classList.add('ready');

const root = document.getElementById('app');
if (!root) throw new Error('élément #app introuvable');

const ctx: Ctx = {
  root,
  games: [],
  me: null,
  navigate(path, options = {}) {
    if (options.replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    void route();
  },
  async refreshMe() {
    ctx.me = await api.me();
    return ctx.me;
  },
};

async function route(): Promise<void> {
  const path = location.pathname;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  window.scrollTo({ top: 0 });

  const login = /^\/login\/([A-Za-z0-9_-]+)$/.exec(path);
  if (login?.[1]) return renderLogin(ctx, login[1]);

  const join = /^\/join\/([A-Za-z0-9_-]+)$/.exec(path);
  if (join?.[1]) return renderJoin(ctx, join[1]);

  const me = ctx.me;
  const group = /^\/g\/(\d+)$/.exec(path);
  if (group?.[1]) {
    if (!me) return ctx.navigate('/', { replace: true });
    return renderDashboard(ctx, Number(group[1]));
  }

  const records = /^\/g\/(\d+)\/records$/.exec(path);
  if (records?.[1]) return renderRecords(ctx, Number(records[1]));

  const week = /^\/g\/(\d+)\/semaine$/.exec(path);
  if (week?.[1]) return renderWeek(ctx, Number(week[1]));

  const player = /^\/g\/(\d+)\/joueur\/(\d+)$/.exec(path);
  if (player?.[1] && player[2]) return renderProfile(ctx, Number(player[1]), Number(player[2]));

  if (path !== '/') {
    return renderProblem(ctx, {
      mood: 'lost',
      title: 'Page introuvable',
      text: 'Cette adresse ne mène nulle part. Le lien est peut-être incomplet : vérifie qu’il a été copié en entier.',
    });
  }
  if (!me) return renderWelcome(ctx);
  if (me.groups.length === 0) return renderFirstGroup(ctx);

  const preferred = me.groups.find((g) => g.id === lastGroup()) ?? me.groups[0];
  if (preferred) ctx.navigate(`/g/${preferred.id}`, { replace: true });
}

// Liens internes (<a data-link>) : navigation sans rechargement.
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('a[data-link]') : null;
  if (!(target instanceof HTMLAnchorElement) || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  ctx.navigate(target.pathname + target.search);
});

window.addEventListener('popstate', () => void route());

watchConnection();

async function boot(): Promise<void> {
  try {
    const [{ games }] = await Promise.all([api.games(), ctx.refreshMe()]);
    ctx.games = games;
    await route();
  } catch (err) {
    document.title = 'Serveur injoignable · Le Kube';
    mount(
      ctx.root,
      h(
        'main',
        { class: 'center' },
        h(
          'section',
          { class: 'card narrow' },
          kube('worried', 96),
          h('h1', { class: 'page-title' }, 'Le classement ne répond pas'),
          h('p', { class: 'muted' }, `${errorText(err)}.`),
          h(
            'ul',
            { class: 'checklist' },
            h('li', null, 'Vérifie ta connexion internet'),
            h('li', null, 'Si ça dure, le serveur redémarre peut-être : réessaie dans une minute'),
          ),
          h('button', { class: 'btn primary', type: 'button', onclick: () => location.reload() }, 'Réessayer'),
        ),
      ),
    );
  }
}

void boot();
