import { api } from './api.js';
import { lastGroup, type Ctx } from './context.js';
import { errorText, h, mount } from './dom.js';
import { renderJoin, renderLogin } from './views/access.js';
import { renderDashboard } from './views/dashboard.js';
import { renderFirstGroup, renderWelcome } from './views/home.js';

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

  const login = /^\/login\/([A-Za-z0-9_-]+)$/.exec(path);
  if (login?.[1]) return renderLogin(ctx, login[1]);

  const join = /^\/join\/([A-Za-z0-9_-]+)$/.exec(path);
  if (join?.[1]) return renderJoin(ctx, join[1]);

  const me = ctx.me;
  const group = /^\/g\/(\d+)$/.exec(path);
  if (group?.[1] && me) return renderDashboard(ctx, Number(group[1]));

  if (path !== '/') return ctx.navigate('/', { replace: true });
  if (!me) return renderWelcome(ctx);
  if (me.groups.length === 0) return renderFirstGroup(ctx);

  document.title = 'Le Kube Gaming';
  const preferred = me.groups.find((g) => g.id === lastGroup()) ?? me.groups[0];
  if (preferred) ctx.navigate(`/g/${preferred.id}`, { replace: true });
}

// Liens internes (<a data-link>) : navigation sans rechargement.
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('a[data-link]') : null;
  if (!(target instanceof HTMLAnchorElement) || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  ctx.navigate(target.pathname);
});

window.addEventListener('popstate', () => void route());

async function boot(): Promise<void> {
  try {
    const [{ games }] = await Promise.all([api.games(), ctx.refreshMe()]);
    ctx.games = games;
    await route();
  } catch (err) {
    mount(
      ctx.root,
      h(
        'main',
        { class: 'center' },
        h(
          'section',
          { class: 'card hero' },
          h('h1', null, 'Oups'),
          h('p', { class: 'form-error' }, errorText(err)),
          h('button', { class: 'primary', onclick: () => location.reload() }, 'Réessayer'),
        ),
      ),
    );
  }
}

void boot();
