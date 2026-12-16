import { api, type GroupRecords, type User } from '../api.js';
import { rememberGroup, type Ctx } from '../context.js';
import { errorText, formatShort, h, haptic, mount } from '../dom.js';
import { icon } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { renderGroupNotFound } from './access.js';
import { dismissable, topbar } from './layout.js';
import { rankBadge } from './standings.js';

type View = 'game' | 'player';

const VIEW_TABS: readonly [View, string][] = [
  ['game', 'Par jeu'],
  ['player', 'Par joueur'],
];

function readQuery(): { view: View; playerId: number | null } {
  const params = new URLSearchParams(location.search);
  const id = Number(params.get('j'));
  return { view: params.get('v') === 'joueur' ? 'player' : 'game', playerId: id > 0 ? id : null };
}

function writeQuery(view: View, playerId: number | null): void {
  const query = view === 'game' ? '' : `?v=joueur${playerId === null ? '' : `&j=${playerId}`}`;
  history.replaceState(null, '', `${location.pathname}${query}`);
}

/** « 12 nov. », avec l'année quand ce n'est pas celle en cours. */
function recordDate(iso: string, today: string): string {
  const year = iso.slice(0, 4);
  return year === today.slice(0, 4) ? formatShort(iso) : `${formatShort(iso)} ${year}`;
}

const youTag = (): HTMLElement => h('span', { class: 'you' }, 'toi');

function byGame(ctx: Ctx, records: GroupRecords, today: string): HTMLElement {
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
                rows.map((row) => {
                  const isMe = row.player.id === ctx.me?.user.id;
                  return h(
                    'li',
                    { class: isMe ? 'me' : null },
                    rankBadge(row.rank),
                    h('span', { class: 'name' }, row.player.name, isMe ? youTag() : null),
                    h('span', { class: 'record' }, row.display),
                    h('time', { class: 'meta', datetime: row.date }, recordDate(row.date, today)),
                  );
                }),
              )
            : h('p', { class: 'quiet' }, 'Personne n’y a encore joué'),
        );
      }),
    ),
  );
}

function playerPicker(ctx: Ctx, members: User[], selected: User, onPick: (id: number) => void): HTMLElement {
  const menu: HTMLDetailsElement = dismissable(
    h(
      'details',
      { class: 'menu player-menu' },
      h(
        'summary',
        { 'aria-label': `Joueur affiché : ${selected.name}. Changer de joueur` },
        h('span', { class: 'avatar' }, selected.name.charAt(0).toUpperCase()),
        h('span', { class: 'player-name' }, selected.name),
        icon('down', 16),
      ),
      h(
        'div',
        { class: 'menu-panel scroll', role: 'menu' },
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
                if (m.id !== selected.id) onPick(m.id);
              },
            },
            h('span', { class: 'avatar sm' }, m.name.charAt(0).toUpperCase()),
            h('span', { class: 'menu-item-text' }, m.name),
            m.id === ctx.me?.user.id ? youTag() : null,
          ),
        ),
      ),
    ),
  );
  return menu;
}

function byPlayer(
  ctx: Ctx,
  records: GroupRecords,
  selected: User,
  today: string,
  onPick: (id: number) => void,
): HTMLElement {
  const rows = ctx.games.map((game) => ({
    game,
    row: records.perGame[game.id].find((r) => r.player.id === selected.id),
  }));
  const firsts = rows.filter(({ row }) => row?.rank === 1).length;
  return h(
    'section',
    { class: 'card', 'aria-label': `Records de ${selected.name}` },
    h(
      'div',
      { class: 'player-head' },
      playerPicker(ctx, records.members, selected, onPick),
      firsts > 0
        ? h('p', { class: 'firsts' }, 'N°1 sur ', h('strong', null, firsts), firsts > 1 ? ' jeux' : ' jeu')
        : h('p', { class: 'firsts' }, 'Aucune première place'),
    ),
    h(
      'ul',
      { class: 'player-records' },
      rows.map(({ game, row }) =>
        h(
          'li',
          { class: row ? null : 'none' },
          gameMark(game.id),
          h('span', { class: 'name' }, game.name),
          h('span', { class: 'record' }, row ? row.display : 'Jamais joué'),
          row ? h('time', { class: 'meta', datetime: row.date }, recordDate(row.date, today)) : null,
          row ? h('span', { class: 'place' }, h('span', { class: 'sr-only' }, 'Rang'), rankBadge(row.rank)) : null,
        ),
      ),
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
  rememberGroup(group.id);
  document.title = `Records · ${group.name} · Le Kube`;

  let { view, playerId } = readQuery();
  const tabsSlot = h('div', { class: 'records-tabs' });
  const content = h('div', null);

  const viewTabs = (redraw: () => void): HTMLElement =>
    h(
      'div',
      { class: 'segmented', role: 'group', 'aria-label': 'Affichage des records' },
      VIEW_TABS.map(([id, label]) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(id === view),
            class: id === view ? 'seg active' : 'seg',
            onclick: () => {
              if (id === view) return;
              haptic('light');
              view = id;
              redraw();
              tabsSlot.querySelector<HTMLElement>('.seg.active')?.focus();
            },
          },
          label,
        ),
      ),
    );

  const show = (records: GroupRecords): void => {
    if (Object.values(records.perGame).every((rows) => rows.length === 0)) {
      tabsSlot.replaceChildren();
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
      return;
    }
    const redraw = (): void => {
      writeQuery(view, playerId);
      show(records);
    };
    tabsSlot.replaceChildren(viewTabs(redraw));
    const today = ctx.me?.today ?? me.today;
    if (view === 'game') {
      content.replaceChildren(byGame(ctx, records, today));
      return;
    }
    const find = (id: number | null): User | undefined => records.members.find((m) => m.id === id);
    content.replaceChildren(
      byPlayer(ctx, records, find(playerId) ?? find(me.user.id) ?? me.user, today, (id) => {
        haptic('light');
        playerId = id;
        redraw();
        content.querySelector<HTMLElement>('.player-menu > summary')?.focus();
      }),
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
    let records: GroupRecords;
    try {
      records = await api.records(group.id);
    } catch (err) {
      tabsSlot.replaceChildren();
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
      return;
    }
    show(records);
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
        tabsSlot,
      ),
      content,
    ),
  );
  await load();
}
