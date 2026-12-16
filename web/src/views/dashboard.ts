import { api, type Leaderboard, type Period, type Score } from '../api.js';
import { rememberGroup, type Ctx } from '../context.js';
import { countUp, errorText, h, haptic, mount, openDialog } from '../dom.js';
import { kube } from '../icons.js';
import { emptyState } from '../ui.js';
import { renderGroupNotFound } from './access.js';
import { topbar } from './layout.js';
import { historyPanel, invitePanel, todayPanel } from './panels.js';
import { gameCards, overallCard, periodBar } from './standings.js';
import { submitPanel } from './submit.js';
import { recapCard } from './week.js';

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

const SLAM_KEY = 'lkg:slam';

/** Le moment rare : tous les jeux du jour joués. Une fois par jour, au moment où ça arrive. */
function celebrateSlam(ctx: Ctx, scores: Score[], today: string): void {
  try {
    if (localStorage.getItem(SLAM_KEY) === today) return;
    localStorage.setItem(SLAM_KEY, today);
  } catch {
    // Sans stockage, on célèbre quand même, une fois par page.
  }
  const points = scores.filter((s) => s.puzzleDate === today).reduce((sum, s) => sum + s.points, 0);
  const figure = h('span', { class: 'slam-figure' }, '0');
  haptic('success');
  const dialog = openDialog(
    'Journée complète',
    h(
      'div',
      { class: 'slam' },
      h('div', { class: 'slam-kube' }, kube('happy', 112)),
      h('p', { class: 'slam-line' }, figure, h('span', { class: 'podium-unit' }, `pts sur ${ctx.games.length * 100}`)),
      h('p', { class: 'dialog-text' }, `Les ${ctx.games.length} jeux du jour sont joués. Rendez-vous demain matin.`),
      h('button', { class: 'btn primary block', type: 'button', onclick: () => dialog.close() }, 'Voir le classement'),
    ),
  );
  dialog.classList.add('slam-dialog');
  countUp(figure, points, 0, 900);
}

/** /g/:id : tableau de bord d'un groupe. */
export async function renderDashboard(ctx: Ctx, groupId: number): Promise<void> {
  const me = ctx.me;
  const group = me?.groups.find((g) => g.id === groupId);
  if (!me) {
    ctx.navigate('/', { replace: true });
    return;
  }
  if (!group) {
    renderGroupNotFound(ctx);
    return;
  }
  rememberGroup(group.id);
  document.title = `${group.name} · Le Kube`;

  let { period, date } = readQuery();
  let doneBefore: number | null = null;

  // Le panneau de saisie est créé une seule fois : un rechargement ne doit pas effacer un collage en cours.
  const submit = submitPanel(ctx, group.id, () => reloadAll());
  submit.classList.add('o-submit');
  const today = h('div', { class: 'slot o-today' });
  const invite = h('div', { class: 'slot o-invite' });
  const historySlot = h('div', { class: 'slot o-history' });
  const recapSlot = h('div', { class: 'slot o-recap' });
  const boardSlot = h(
    'div',
    { class: 'slot o-board stack-lg' },
    h(
      'div',
      { class: 'card skeleton-card', 'aria-busy': 'true' },
      h('span', { class: 'spinner' }),
      'Chargement du classement…',
    ),
  );
  const gamesSlot = h('div', { class: 'slot o-games' });

  mount(
    ctx.root,
    topbar(ctx, group.id),
    h(
      'main',
      { class: 'dashboard' },
      h('div', { class: 'col-main' }, recapSlot, boardSlot, gamesSlot),
      h(
        'aside',
        { class: 'col-side', 'aria-label': 'Mes résultats et mon groupe' },
        submit,
        today,
        invite,
        historySlot,
      ),
    ),
  );

  const failure = (err: unknown): void => {
    boardSlot.replaceChildren(
      h(
        'section',
        { class: 'card' },
        emptyState({
          mood: 'worried',
          title: 'Le classement n’a pas pu se charger',
          text: `${errorText(err)}. Vérifie ta connexion, puis réessaie.`,
          action: h('button', { class: 'btn', type: 'button', onclick: () => void reloadAll() }, 'Réessayer'),
        }),
      ),
    );
    gamesSlot.replaceChildren();
  };

  const reloadAll = async (): Promise<void> => {
    let board: Leaderboard;
    let scores: Score[];
    try {
      [board, { scores }] = await Promise.all([api.leaderboard(group.id, period, date), api.myScores()]);
    } catch (err) {
      failure(err);
      return;
    }
    const todayIso = ctx.me?.today ?? me.today;
    const current = ctx.me?.groups.find((g) => g.id === group.id) ?? group;

    today.replaceChildren(todayPanel(ctx, scores, todayIso));
    invite.replaceChildren(
      invitePanel(current, board.members, async () => {
        await ctx.refreshMe();
        await reloadAll();
      }),
    );
    historySlot.replaceChildren(historyPanel(ctx, scores, reloadAll));
    renderBoard(board, todayIso);

    const done = ctx.games.filter((g) => scores.some((s) => s.game === g.id && s.puzzleDate === todayIso)).length;
    if (doneBefore !== null && doneBefore < ctx.games.length && done === ctx.games.length && ctx.games.length > 0) {
      celebrateSlam(ctx, scores, todayIso);
    }
    doneBefore = done;
  };

  const renderBoard = (board: Leaderboard, todayIso: string): void => {
    boardSlot.replaceChildren(
      periodBar(board, todayIso, (nextPeriod, nextDate) => {
        period = nextPeriod;
        date = nextDate === todayIso ? null : nextDate;
        writeQuery(period, date);
        void reloadBoard();
      }),
      overallCard(ctx, group.id, board),
    );
    gamesSlot.replaceChildren(gameCards(ctx, group.id, board));
  };

  const reloadBoard = async (): Promise<void> => {
    boardSlot.classList.add('is-loading');
    try {
      renderBoard(await api.leaderboard(group.id, period, date), ctx.me?.today ?? me.today);
    } catch (err) {
      failure(err);
    } finally {
      boardSlot.classList.remove('is-loading');
    }
  };

  const announceRecap = async (): Promise<void> => {
    try {
      const card = await recapCard(group.id, me.today);
      if (card) recapSlot.replaceChildren(card);
    } catch {
      // Simple annonce : en échec, le classement affiche déjà l'erreur et la page Semaine reste accessible.
    }
  };

  await Promise.all([reloadAll(), announceRecap()]);
}
