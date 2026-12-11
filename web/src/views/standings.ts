import type { GameCell, GameRow, Leaderboard, OverallRow, Period } from '../api.js';
import type { Ctx } from '../context.js';
import { formatMonth, formatShort, h, relativeDay } from '../dom.js';

const PERIOD_TABS: readonly [Period, string][] = [
  ['day', 'Jour'],
  ['week', 'Semaine'],
  ['month', 'Mois'],
  ['all', 'Tout'],
];

const MEDALS = ['🥇', '🥈', '🥉'];

function rankBadge(rank: number | null): HTMLElement {
  if (rank === null) return h('span', { class: 'rank none' }, '–');
  return h('span', { class: `rank r${rank}` }, MEDALS[rank - 1] ?? String(rank));
}

export function periodLabel(board: Leaderboard, today: string): string {
  switch (board.period) {
    case 'day':
      return relativeDay(board.anchor, today);
    case 'week':
      return board.start && board.end
        ? `Semaine du ${formatShort(board.start)} au ${formatShort(board.end)}`
        : 'Semaine';
    case 'month': {
      const label = formatMonth(board.anchor);
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
    case 'all':
      return 'Depuis le début';
  }
}

export function periodBar(
  board: Leaderboard,
  today: string,
  onChange: (period: Period, date: string | null) => void,
): HTMLElement {
  const tabs = h(
    'div',
    { class: 'tabs', role: 'tablist' },
    PERIOD_TABS.map(([period, label]) =>
      h(
        'button',
        {
          role: 'tab',
          'aria-selected': String(period === board.period),
          class: period === board.period ? 'tab active' : 'tab',
          onclick: () => onChange(period, board.anchor),
        },
        label,
      ),
    ),
  );
  const nav = h(
    'div',
    { class: 'period-nav' },
    h(
      'button',
      {
        class: 'icon-btn',
        'aria-label': 'Période précédente',
        disabled: board.previous === null,
        onclick: () => onChange(board.period, board.previous),
      },
      '‹',
    ),
    h('span', { class: 'period-label' }, periodLabel(board, today)),
    h(
      'button',
      {
        class: 'icon-btn',
        'aria-label': 'Période suivante',
        disabled: board.next === null,
        onclick: () => onChange(board.period, board.next),
      },
      '›',
    ),
  );
  const isCurrent =
    board.period === 'all' ||
    (board.start !== null && board.end !== null && board.start <= today && today <= board.end);
  if (!isCurrent) {
    nav.append(h('button', { class: 'link-btn', onclick: () => onChange(board.period, null) }, 'Aujourd’hui'));
  }
  return h('div', { class: 'period-bar' }, tabs, nav);
}

function gameCell(cell: GameCell | undefined, period: Period): HTMLElement {
  if (!cell) return h('td', { class: 'cell empty' }, '·');
  const detail = period === 'day' && cell.display ? cell.display : `${cell.count} partie${cell.count > 1 ? 's' : ''}`;
  return h('td', { class: 'cell' }, h('span', { class: 'pts' }, cell.points), h('span', { class: 'res' }, detail));
}

function overallRow(ctx: Ctx, row: OverallRow, period: Period): HTMLElement {
  const isMe = row.player.id === ctx.me?.user.id;
  return h(
    'tr',
    { class: isMe ? 'me' : null },
    h('td', null, rankBadge(row.rank)),
    h('td', { class: 'player' }, row.player.name, isMe ? h('span', { class: 'you' }, 'toi') : null),
    ctx.games.map((g) => gameCell(row.byGame[g.id], period)),
    h('td', { class: 'total' }, row.played > 0 ? row.total : '–'),
  );
}

export function overallCard(ctx: Ctx, board: Leaderboard): HTMLElement {
  const anyScore = board.overall.some((r) => r.played > 0);
  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, '🏆 Classement général'),
      h('span', { class: 'muted small' }, `max ${ctx.games.length * 100} pts / jour`),
    ),
    h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'board' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', null, '#'),
            h('th', null, 'Joueur'),
            ctx.games.map((g) =>
              h(
                'th',
                { class: `game-${g.id}`, title: g.name },
                h('span', { class: 'th-emoji' }, g.emoji),
                h('span', { class: 'th-name' }, g.name),
              ),
            ),
            h('th', null, 'Total'),
          ),
        ),
        h(
          'tbody',
          null,
          board.overall.map((row) => overallRow(ctx, row, board.period)),
        ),
      ),
    ),
    anyScore
      ? null
      : h('p', { class: 'empty-state' }, 'Personne n’a encore posté de résultat sur cette période. Lance-toi !'),
  );
}

function gameRowItem(ctx: Ctx, row: GameRow, period: Period): HTMLElement {
  const isMe = row.player.id === ctx.me?.user.id;
  const detail = period === 'day' ? row.best : `${row.count} × · moy. ${row.average} · best ${row.best}`;
  return h(
    'li',
    { class: isMe ? 'me' : null },
    rankBadge(row.rank),
    h('span', { class: 'name' }, row.player.name),
    h('span', { class: 'res' }, detail),
    h('span', { class: 'pts' }, row.points),
  );
}

export function gameCards(ctx: Ctx, board: Leaderboard): HTMLElement {
  return h(
    'div',
    { class: 'game-grid' },
    ctx.games.map((game) => {
      const rows = board.perGame[game.id];
      return h(
        'section',
        { class: `card game-card game-${game.id}` },
        h(
          'div',
          { class: 'card-head' },
          h('h3', null, h('span', { class: 'emoji' }, game.emoji), game.name),
          h('a', { href: game.url, target: '_blank', rel: 'noopener noreferrer', class: 'play' }, 'Jouer ↗'),
        ),
        rows.length > 0
          ? h(
              'ol',
              { class: 'mini-board' },
              rows.map((row) => gameRowItem(ctx, row, board.period)),
            )
          : h('p', { class: 'empty-state' }, 'Aucun résultat.'),
        h('p', { class: 'scoring' }, `Barème : ${game.scoring}`),
      );
    }),
  );
}
