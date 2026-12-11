import { api, type Leaderboard, type Period, type Score } from '../api.js';
import { rememberGroup, type Ctx } from '../context.js';
import { errorText, h, mount } from '../dom.js';
import { topbar } from './layout.js';
import { historyPanel, invitePanel, todayPanel } from './panels.js';
import { gameCards, overallCard, periodBar } from './standings.js';
import { submitPanel } from './submit.js';

const PERIODS: readonly Period[] = ['day', 'week', 'month', 'all'];

function readQuery(): { period: Period; date: string | null } {
  const params = new URLSearchParams(location.search);
  const p = params.get('p');
  const d = params.get('d');
  return {
    period: PERIODS.find((x) => x === p) ?? 'day',
    date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
  };
}

function writeQuery(period: Period, date: string | null): void {
  const params = new URLSearchParams();
  if (period !== 'day') params.set('p', period);
  if (date) params.set('d', date);
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}`);
}

/** /g/:id — tableau de bord d'un groupe. */
export async function renderDashboard(ctx: Ctx, groupId: number): Promise<void> {
  const me = ctx.me;
  const group = me?.groups.find((g) => g.id === groupId);
  if (!me || !group) {
    ctx.navigate('/', { replace: true });
    return;
  }
  rememberGroup(group.id);
  document.title = `${group.name} · Le Kube Gaming`;

  let { period, date } = readQuery();
  // Le panneau de saisie est créé une seule fois : un rechargement ne doit pas effacer un collage en cours.
  const sidePanels = h('div', { class: 'side-panels' });
  const side = h(
    'aside',
    { class: 'col-side' },
    submitPanel(ctx, () => reloadAll()),
    sidePanels,
  );
  const main = h('div', { class: 'col-main' }, h('p', { class: 'muted' }, 'Chargement du classement…'));
  mount(ctx.root, topbar(ctx, group.id), h('main', { class: 'dashboard' }, side, main));

  const reloadAll = async (): Promise<void> => {
    let board: Leaderboard;
    let scores: Score[];
    try {
      [board, { scores }] = await Promise.all([api.leaderboard(group.id, period, date), api.myScores()]);
    } catch (err) {
      main.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'form-error' }, errorText(err))));
      return;
    }
    const today = ctx.me?.today ?? me.today;
    const current = ctx.me?.groups.find((g) => g.id === group.id) ?? group;

    sidePanels.replaceChildren(
      todayPanel(ctx, scores, today),
      invitePanel(current, board.members, async () => {
        await ctx.refreshMe();
        await reloadAll();
      }),
      historyPanel(ctx, scores, reloadAll),
    );
    renderBoard(board, today);
  };

  const renderBoard = (board: Leaderboard, today: string): void => {
    main.replaceChildren(
      periodBar(board, today, (nextPeriod, nextDate) => {
        period = nextPeriod;
        date = nextDate === today ? null : nextDate;
        writeQuery(period, date);
        void reloadBoard();
      }),
      overallCard(ctx, board),
      gameCards(ctx, board),
    );
  };

  const reloadBoard = async (): Promise<void> => {
    try {
      renderBoard(await api.leaderboard(group.id, period, date), ctx.me?.today ?? me.today);
    } catch (err) {
      main.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'form-error' }, errorText(err))));
    }
  };

  await reloadAll();
}
