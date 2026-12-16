import { api, type GroupRecords } from '../api.js';
import { rememberGroup, type Ctx } from '../context.js';
import { errorText, h, mount } from '../dom.js';
import { emptyState, gameMark } from '../ui.js';
import { renderGroupNotFound } from './access.js';
import { topbar } from './layout.js';
import { playerLink, profilePath, shortDate, youTag } from './players.js';
import { rankBadge } from './standings.js';

/** Ancienne vue « Par joueur » (`?v=joueur&j=<id>`), passée dans le profil : l'id demandé, ou null. */
function formerPlayerView(myId: number): number | null {
  const params = new URLSearchParams(location.search);
  if (params.get('v') !== 'joueur') return null;
  const id = Number(params.get('j'));
  return Number.isInteger(id) && id > 0 ? id : myId;
}

function recordsCard(ctx: Ctx, groupId: number, records: GroupRecords, today: string): HTMLElement {
  return h(
    'section',
    { class: 'card games-card', 'aria-label': 'Records par jeu' },
    h(
      'div',
      { class: 'game-grid flush' },
      ctx.games.map((game) => {
        const rows = records.perGame[game.id];
        return h(
          'article',
          { class: 'game-block' },
          h('div', { class: 'game-head' }, gameMark(game.id), h('h2', null, game.name)),
          rows.length > 0
            ? h(
                'ol',
                { class: 'mini-board records' },
                rows.map((row) =>
                  h(
                    'li',
                    { class: row.player.id === ctx.me?.user.id ? 'me' : null },
                    rankBadge(row.rank),
                    h('span', { class: 'name' }, playerLink(groupId, row.player), youTag(ctx, row.player.id)),
                    h('span', { class: 'record' }, row.display),
                    h('time', { class: 'meta', datetime: row.date }, shortDate(row.date, today)),
                  ),
                ),
              )
            : h('p', { class: 'quiet' }, 'Personne n’y a encore joué'),
        );
      }),
    ),
  );
}

/** /g/:id/records : meilleur résultat de chacun dans chaque jeu, depuis le début. */
export async function renderRecords(ctx: Ctx, groupId: number): Promise<void> {
  const me = ctx.me;
  if (!me) {
    ctx.navigate('/', { replace: true });
    return;
  }
  const group = me.groups.find((g) => g.id === groupId);
  if (!group) {
    renderGroupNotFound(ctx);
    return;
  }
  const playerId = formerPlayerView(me.user.id);
  if (playerId !== null) {
    ctx.navigate(profilePath(group.id, playerId), { replace: true });
    return;
  }
  rememberGroup(group.id);
  document.title = `Records · ${group.name} · Le Kube`;
  const content = h('div', null);

  const show = (records: GroupRecords): void => {
    if (Object.values(records.perGame).some((rows) => rows.length > 0)) {
      content.replaceChildren(recordsCard(ctx, group.id, records, ctx.me?.today ?? me.today));
      return;
    }
    content.replaceChildren(
      h(
        'section',
        { class: 'card' },
        emptyState({
          mood: 'sleep',
          title: 'Aucun record pour l’instant',
          text: 'Le premier résultat collé dans ce groupe devient le record à battre.',
          action: h('a', { class: 'btn primary', href: `/g/${group.id}`, 'data-link': true }, 'Coller un résultat'),
        }),
      ),
    );
  };

  const load = async (): Promise<void> => {
    content.replaceChildren(
      h(
        'div',
        { class: 'card skeleton-card', 'aria-busy': 'true' },
        h('span', { class: 'spinner' }),
        'Chargement des records…',
      ),
    );
    try {
      show(await api.records(group.id));
    } catch (err) {
      content.replaceChildren(
        h(
          'section',
          { class: 'card' },
          emptyState({
            mood: 'worried',
            title: 'Les records n’ont pas pu se charger',
            text: `${errorText(err)}. Vérifie ta connexion, puis réessaie.`,
            action: h('button', { class: 'btn', type: 'button', onclick: () => void load() }, 'Réessayer'),
          }),
        ),
      );
    }
  };

  mount(
    ctx.root,
    topbar(ctx, group.id, 'records'),
    h(
      'main',
      { class: 'records-page' },
      h(
        'div',
        { class: 'records-head' },
        h(
          'div',
          null,
          h('h1', { class: 'page-title' }, 'Records'),
          h('p', { class: 'muted small' }, 'Le meilleur résultat de chacun, depuis le début'),
        ),
      ),
      content,
    ),
  );
  await load();
}
