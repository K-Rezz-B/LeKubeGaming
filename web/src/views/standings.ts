import type { GameCell, GameRow, Leaderboard, OverallRow, Period } from '../api.js';
import type { Ctx } from '../context.js';
import { capitalize, countUp, formatMonth, formatShort, h, haptic, relativeDay } from '../dom.js';
import { icon } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { playerLink, streakTag, youTag } from './players.js';

const PERIOD_TABS: readonly [Period, string][] = [
  ['day', 'Jour'],
  ['week', 'Semaine'],
  ['month', 'Mois'],
  ['all', 'Tout'],
];

export function rankBadge(rank: number | null): HTMLElement {
  if (rank === null) return h('span', { class: 'rank none', 'aria-label': 'Pas classé' }, '–');
  return h('span', { class: `rank r${rank}` }, String(rank));
}

export function periodLabel(board: Leaderboard, today: string): string {
  switch (board.period) {
    case 'day':
      return relativeDay(board.anchor, today);
    case 'week':
      return board.start && board.end
        ? `Semaine du ${formatShort(board.start)} au ${formatShort(board.end)}`
        : 'Semaine';
    case 'month':
      return capitalize(formatMonth(board.anchor));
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
    { class: 'segmented', role: 'tablist', 'aria-label': 'Période' },
    PERIOD_TABS.map(([period, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(period === board.period),
          class: period === board.period ? 'seg active' : 'seg',
          onclick: () => {
            if (period === board.period) return;
            haptic('light');
            onChange(period, board.anchor);
          },
        },
        label,
      ),
    ),
  );
  const isCurrent =
    board.period === 'all' ||
    (board.start !== null && board.end !== null && board.start <= today && today <= board.end);
  const nav = h(
    'div',
    { class: 'period-nav' },
    board.period === 'all'
      ? null
      : h(
          'button',
          {
            class: 'icon-btn',
            type: 'button',
            'aria-label': 'Période précédente',
            disabled: board.previous === null,
            onclick: () => onChange(board.period, board.previous),
          },
          icon('left'),
        ),
    h('h1', { class: 'period-label' }, periodLabel(board, today)),
    board.period === 'all'
      ? null
      : h(
          'button',
          {
            class: 'icon-btn',
            type: 'button',
            'aria-label': 'Période suivante',
            disabled: board.next === null,
            onclick: () => onChange(board.period, board.next),
          },
          icon('right'),
        ),
    isCurrent
      ? null
      : h(
          'button',
          { class: 'btn sm', type: 'button', onclick: () => onChange(board.period, null) },
          'Revenir à aujourd’hui',
        ),
  );
  return h('div', { class: 'period-bar' }, nav, tabs);
}

function gameCell(cell: GameCell | undefined, period: Period): HTMLElement {
  if (!cell) return h('td', { class: 'cell none' }, h('span', { class: 'pts' }, '–'));
  const detail = period === 'day' && cell.display ? cell.display : `${cell.count} partie${cell.count > 1 ? 's' : ''}`;
  return h('td', { class: 'cell' }, h('span', { class: 'pts' }, cell.points), h('span', { class: 'res' }, detail));
}

function overallRow(ctx: Ctx, groupId: number, board: Leaderboard, row: OverallRow): HTMLElement {
  const isMe = row.player.id === ctx.me?.user.id;
  return h(
    'tr',
    { class: isMe ? 'me' : null },
    h('td', { class: 'c-rank' }, rankBadge(row.rank)),
    h(
      'th',
      { class: 'player', scope: 'row' },
      playerLink(groupId, row.player),
      youTag(ctx, row.player.id),
      streakTag(board.streaks[row.player.id]),
    ),
    ctx.games.map((g) => gameCell(row.byGame[g.id], board.period)),
    h('td', { class: 'total' }, row.played > 0 ? row.total : '–'),
  );
}

/** Podium : les trois premiers en grands chiffres (le moment de l'écran). */
export function podium(ctx: Ctx, groupId: number, rows: OverallRow[], maxPoints: number): HTMLElement | null {
  const top = rows.filter((r) => r.played > 0 && r.rank !== null).slice(0, 3);
  if (top.length === 0) return null;
  const leader = top[0]?.total ?? 0;
  return h(
    'ol',
    { class: 'podium' },
    top.map((row, i) => {
      const value = h('span', { class: 'podium-total' }, '0');
      countUp(value, row.total, 0, 700 + i * 120);
      const gap = leader - row.total;
      return h(
        'li',
        { class: `podium-slot p${i + 1}${row.player.id === ctx.me?.user.id ? ' me' : ''}` },
        h('span', { class: 'podium-rank' }, `${row.rank ?? '–'}`),
        h('span', { class: 'podium-name' }, playerLink(groupId, row.player)),
        h('span', { class: 'podium-figure' }, value, h('span', { class: 'podium-unit' }, 'pts')),
        h(
          'span',
          { class: 'podium-meta' },
          i === 0
            ? `${row.played} partie${row.played > 1 ? 's' : ''}${maxPoints > 0 ? ` · ${Math.round((row.total / maxPoints) * 100)} % du max` : ''}`
            : `${gap} pts derrière`,
        ),
        h(
          'span',
          { class: 'podium-bar' },
          h('span', { class: `fill w${Math.max(1, Math.round((row.total / Math.max(leader, 1)) * 20))}` }),
        ),
      );
    }),
  );
}

export function overallCard(ctx: Ctx, groupId: number, board: Leaderboard): HTMLElement {
  const anyScore = board.overall.some((r) => r.played > 0);
  const maxPoints = board.period === 'day' ? ctx.games.length * 100 : 0;
  return h(
    'section',
    { class: 'card board-card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Classement général'),
      h('span', { class: 'meta' }, `${ctx.games.length * 100} pts max par jour`),
    ),
    anyScore
      ? podium(ctx, groupId, board.overall, maxPoints)
      : emptyState({
          mood: 'sleep',
          title: 'Personne n’a encore joué sur cette période',
          text: `${board.members.length} joueur${board.members.length > 1 ? 's' : ''} dans le groupe. Le premier résultat collé ouvre le classement.`,
          compact: true,
        }),
    h(
      'div',
      { class: 'table-wrap', hidden: !anyScore },
      h(
        'table',
        { class: 'board' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { class: 'c-rank', scope: 'col' }, h('span', { class: 'sr-only' }, 'Rang'), '#'),
            h('th', { scope: 'col', class: 'player' }, 'Joueur'),
            ctx.games.map((g) =>
              h(
                'th',
                { scope: 'col', class: 'c-game', 'aria-label': g.name },
                gameMark(g.id, 'sm'),
                h('span', { class: 'th-name' }, g.name),
              ),
            ),
            h('th', { scope: 'col', class: 'total' }, 'Total'),
          ),
        ),
        h(
          'tbody',
          null,
          board.overall.map((row) => overallRow(ctx, groupId, board, row)),
        ),
      ),
    ),
  );
}

function gameRowItem(ctx: Ctx, groupId: number, row: GameRow, period: Period): HTMLElement {
  const isMe = row.player.id === ctx.me?.user.id;
  const detail = period === 'day' ? row.best : `${row.count} × · moy. ${row.average} · meilleur ${row.best}`;
  return h(
    'li',
    { class: isMe ? 'me' : null },
    rankBadge(row.rank),
    h('span', { class: 'name' }, playerLink(groupId, row.player)),
    h('span', { class: 'res' }, detail),
    h('span', { class: 'pts' }, row.points),
  );
}

export function gameCards(ctx: Ctx, groupId: number, board: Leaderboard): HTMLElement {
  return h(
    'section',
    { class: 'card games-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Par jeu')),
    h(
      'div',
      { class: 'game-grid' },
      ctx.games.map((game) => {
        const rows = board.perGame[game.id];
        return h(
          'article',
          { class: 'game-block' },
          h(
            'div',
            { class: 'game-head' },
            gameMark(game.id),
            h('h3', null, game.name),
            h(
              'a',
              { href: game.url, target: '_blank', rel: 'noopener noreferrer', class: 'text-link' },
              'Jouer',
              icon('external', 14),
            ),
          ),
          rows.length > 0
            ? h(
                'ol',
                { class: 'mini-board' },
                rows.map((row) => gameRowItem(ctx, groupId, row, board.period)),
              )
            : h('p', { class: 'quiet' }, 'Aucun résultat sur cette période'),
          h('p', { class: 'scoring' }, game.scoring),
        );
      }),
    ),
  );
}
