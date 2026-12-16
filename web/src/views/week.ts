import { api, type Highlight, type Recap } from '../api.js';
import { gameById, rememberGroup, type Ctx } from '../context.js';
import { addDays, copyText, errorText, formatDay, formatShort, h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { renderGroupNotFound } from './access.js';
import { topbar } from './layout.js';
import { playerLink, plural } from './players.js';
import { podium, rankBadge } from './standings.js';

// ── Carte du lundi ─────────────────────────────────────────────────────

const seenKey = (groupId: number): string => `lkg:recap:${groupId}`;

/** Lundi du dernier récap ouvert ou fermé ; '' si aucun. */
function lastSeen(groupId: number): string {
  try {
    return localStorage.getItem(seenKey(groupId)) ?? '';
  } catch {
    return '';
  }
}

function markSeen(groupId: number, start: string): void {
  if (lastSeen(groupId) >= start) return;
  try {
    localStorage.setItem(seenKey(groupId), start);
  } catch {
    // Stockage indisponible : la carte reviendra à la prochaine visite.
  }
}

/** Lundi de la semaine passée. */
function previousMonday(today: string): string {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(today, -weekday - 7);
}

/** Annonce le récap de la semaine passée jusqu'à ce qu'il soit ouvert ou fermé. null = rien à annoncer. */
export async function recapCard(groupId: number, today: string): Promise<HTMLElement | null> {
  const start = previousMonday(today);
  if (lastSeen(groupId) >= start) return null;
  const { standings } = await api.recap(groupId, start);
  const winners = standings.filter((r) => r.rank === 1);
  const lead = winners[0];
  if (!lead) return null;
  const names = new Intl.ListFormat('fr-FR').format(winners.map((w) => w.player.name));
  const card = h(
    'section',
    { class: 'card recap-card', 'aria-label': 'Récap de la semaine passée' },
    h(
      'div',
      { class: 'recap-text' },
      h('h2', null, 'Le récap de la semaine passée est prêt'),
      h('p', { class: 'muted small' }, `En tête : ${names}, avec ${lead.total} pts`),
    ),
    h('a', { class: 'btn', href: `/g/${groupId}/semaine?d=${start}`, 'data-link': true }, 'Voir le récap'),
    h(
      'button',
      {
        class: 'icon-btn',
        type: 'button',
        'aria-label': 'Fermer l’annonce du récap',
        onclick: () => {
          markSeen(groupId, start);
          card.remove();
        },
      },
      icon('close', 16),
    ),
  );
  return card;
}

// ── Page Semaine ───────────────────────────────────────────────────────

/** Texte prêt à coller dans une messagerie. */
function shareText(ctx: Ctx, groupName: string, recap: Recap): string {
  const detail = (item: Highlight): string =>
    `${item.player.name}, ${gameById(ctx, item.game)?.name ?? item.game} ${item.display}`;
  return [
    `${groupName}, semaine du ${formatShort(recap.start)}${recap.inProgress ? ' (en cours)' : ''}`,
    ...recap.standings.filter((r) => r.rank !== null).map((r) => `${r.rank}. ${r.player.name} ${r.total} pts`),
    recap.best ? `Plus belle perf : ${detail(recap.best)}` : null,
    recap.worst ? `Pire raté : ${detail(recap.worst)}` : null,
    recap.comeback ? `Remontada : ${recap.comeback.player.name}, +${recap.comeback.gain} pts` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

function moment(title: string, ...content: (HTMLElement | null)[]): HTMLElement {
  return h('div', { class: 'moment' }, h('h3', null, title), ...content);
}

const figure = (value: number): HTMLElement =>
  h('p', { class: 'moment-figure' }, `${value > 0 ? '+' : ''}${value}`, h('span', { class: 'podium-unit' }, 'pts'));

function highlightMoment(ctx: Ctx, groupId: number, title: string, item: Highlight | null): HTMLElement {
  if (!item) return moment(title, h('p', { class: 'quiet' }, 'Rien à signaler pour l’instant'));
  return moment(
    title,
    figure(item.points - item.average),
    h('p', null, playerLink(groupId, item.player)),
    h(
      'p',
      { class: 'moment-game' },
      gameMark(item.game, 'sm'),
      `${gameById(ctx, item.game)?.name ?? item.game}, ${item.display}`,
    ),
    h('p', { class: 'sub' }, `${item.points} pts contre ${item.average} d’habitude`),
  );
}

function comebackMoment(groupId: number, { comeback, inProgress }: Recap): HTMLElement {
  if (!comeback) {
    return moment(
      'Remontada',
      h('p', { class: 'quiet' }, inProgress ? 'À découvrir lundi' : 'Personne n’a fait mieux que la semaine d’avant'),
    );
  }
  const { player, gain, total } = comeback;
  return moment(
    'Remontada',
    figure(gain),
    h('p', null, playerLink(groupId, player)),
    h('p', { class: 'sub' }, `${total} pts contre ${total - gain} la semaine d’avant`),
  );
}

function feedCard(title: string, empty: string, rows: HTMLElement[]): HTMLElement {
  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, title), h('span', { class: 'meta' }, String(rows.length))),
    rows.length === 0 ? h('p', { class: 'quiet' }, empty) : h('ul', { class: 'feed' }, rows),
  );
}

function weekPodium(ctx: Ctx, groupId: number, recap: Recap): HTMLElement {
  const others = recap.standings.filter((r) => r.rank !== null).slice(3);
  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Podium')),
    podium(ctx, groupId, recap.standings, 0),
    others.length > 0
      ? h(
          'ol',
          { class: 'mini-board' },
          others.map((row) =>
            h(
              'li',
              { class: row.player.id === ctx.me?.user.id ? 'me' : null },
              rankBadge(row.rank),
              h('span', { class: 'name' }, playerLink(groupId, row.player)),
              h('span', { class: 'res' }, plural(row.played, 'partie')),
              h('span', { class: 'pts' }, row.total),
            ),
          ),
        )
      : null,
  );
}

function weekContent(ctx: Ctx, groupId: number, recap: Recap): HTMLElement[] {
  return [
    weekPodium(ctx, groupId, recap),
    h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Les moments de la semaine')),
      h(
        'div',
        { class: 'moments' },
        highlightMoment(ctx, groupId, 'Plus belle perf', recap.best),
        highlightMoment(ctx, groupId, 'Pire raté', recap.worst),
        comebackMoment(groupId, recap),
      ),
    ),
    h(
      'div',
      { class: 'week-cols' },
      feedCard(
        'Records battus',
        'Aucun record battu cette semaine',
        recap.records.map((r) =>
          h(
            'li',
            null,
            gameMark(r.game),
            h(
              'span',
              { class: 'name' },
              playerLink(groupId, r.player),
              h(
                'span',
                { class: 'sub' },
                `${gameById(ctx, r.game)?.name ?? r.game}, record ${r.scope === 'group' ? 'du groupe' : 'personnel'}`,
              ),
            ),
            h('span', { class: 'record' }, r.display),
          ),
        ),
      ),
      feedCard(
        'Badges gagnés',
        'Aucun badge gagné cette semaine',
        recap.badges.map((b) =>
          h(
            'li',
            { class: 'no-mark' },
            h('span', { class: 'name' }, playerLink(groupId, b.player), h('span', { class: 'sub' }, b.name)),
            h('time', { class: 'meta', datetime: b.date }, formatShort(b.date)),
          ),
        ),
      ),
    ),
  ];
}

function readDate(): string | null {
  const d = new URLSearchParams(location.search).get('d');
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/** /g/:id/semaine : récap d'une semaine du groupe. */
export async function renderWeek(ctx: Ctx, groupId: number): Promise<void> {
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
  document.title = `Semaine · ${group.name} · Le Kube`;
  const page = h('main', { class: 'records-page week-page' });

  const weekButton = (label: string, glyph: 'left' | 'right', date: string | null): HTMLElement =>
    h(
      'button',
      {
        class: `icon-btn week-${glyph}`,
        type: 'button',
        'aria-label': label,
        disabled: date === null,
        onclick: async () => {
          history.replaceState(null, '', `${location.pathname}?d=${date}`);
          await load();
          // La barre vient d'être redessinée : on peut enchaîner au clavier.
          page.querySelector<HTMLElement>(`.week-${glyph}`)?.focus();
        },
      },
      icon(glyph),
    );

  const show = (recap: Recap): void => {
    const copy = h('button', { class: 'btn', type: 'button' }, icon('copy', 16), 'Copier le résumé');
    copy.addEventListener('click', () => void copyText(shareText(ctx, group.name, recap), undefined, copy));
    const played = recap.standings.some((r) => r.rank !== null);
    page.replaceChildren(
      h(
        'div',
        { class: 'records-head' },
        h(
          'div',
          { class: 'week-nav' },
          weekButton('Semaine précédente', 'left', recap.previous),
          weekButton('Semaine suivante', 'right', recap.next),
          h(
            'div',
            null,
            h('h1', { class: 'page-title' }, `Semaine du ${formatShort(recap.start)} au ${formatShort(recap.end)}`),
            h(
              'p',
              { class: 'muted small' },
              recap.inProgress ? `En cours jusqu’au ${formatDay(recap.end)}` : 'Semaine terminée',
            ),
          ),
        ),
        played ? copy : null,
      ),
      ...(played
        ? weekContent(ctx, group.id, recap)
        : [
            h(
              'section',
              { class: 'card' },
              emptyState({
                mood: 'sleep',
                title: 'Personne n’a joué cette semaine',
                text: 'Le récap se remplit dès le premier résultat collé.',
                action: h(
                  'a',
                  { class: 'btn primary', href: `/g/${group.id}`, 'data-link': true },
                  'Coller un résultat',
                ),
              }),
            ),
          ]),
    );
  };

  let sequence = 0;
  const load = async (): Promise<void> => {
    const current = ++sequence;
    page.classList.add('is-loading');
    try {
      const recap = await api.recap(group.id, readDate());
      if (current !== sequence) return;
      // Regarder la semaine en cours ne vaut pas lecture du récap de la précédente.
      if (!recap.inProgress) markSeen(group.id, recap.start);
      show(recap);
    } catch (err) {
      if (current !== sequence) return;
      page.replaceChildren(
        h(
          'section',
          { class: 'card' },
          emptyState({
            mood: 'worried',
            title: 'Le récap n’a pas pu se charger',
            text: `${errorText(err)}. Vérifie ta connexion, puis réessaie.`,
            action: h('button', { class: 'btn', type: 'button', onclick: () => void load() }, 'Réessayer'),
          }),
        ),
      );
    } finally {
      if (current === sequence) page.classList.remove('is-loading');
    }
  };

  page.append(
    h(
      'div',
      { class: 'card skeleton-card', 'aria-busy': 'true' },
      h('span', { class: 'spinner' }),
      'Chargement du récap…',
    ),
  );
  mount(ctx.root, topbar(ctx, group.id, 'week'), page);
  await load();
}
