import { api, ApiError, type BadgeFamily, type Profile, type ProfileBadge, type ProfileGame } from '../api.js';
import { gameById, rememberGroup, type Ctx } from '../context.js';
import { capitalize, countUp, errorText, formatDay, h, mount } from '../dom.js';
import { icon, svg, type IconName } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { renderGroupNotFound, renderProblem } from './access.js';
import { curveChart } from './curve.js';
import { duelCard } from './duel.js';
import { topbar } from './layout.js';
import { playerPicker } from './picker.js';
import { plural, profilePath, shortDate, youTag } from './players.js';
import { rankBadge } from './standings.js';

const NUMBER = new Intl.NumberFormat('fr-FR');

const DAY_LABELS = { won: 'journée gagnée', played: 'joué', missed: 'pas joué' } as const;

/** En-tête : la série et les 20 derniers jours ouvrés, en carrés comme un texte de partage. */
function summaryCard(ctx: Ctx, groupId: number, profile: Profile): HTMLElement {
  const { streak, player } = profile;
  const figure = h('span', { class: `streak-figure${streak.current === 0 ? ' muted' : ''}` }, '0');
  countUp(figure, streak.current);
  const stat = (label: string, value: string): HTMLElement =>
    h('div', null, h('dt', null, label), h('dd', null, value));
  return h(
    'section',
    { class: 'card profile-summary', 'aria-label': 'Résumé' },
    h(
      'div',
      { class: 'profile-who' },
      playerPicker(ctx, {
        members: profile.members,
        selected: player,
        label: 'Profil affiché',
        className: 'title',
        onPick: (id) => ctx.navigate(profilePath(groupId, id)),
      }),
      youTag(ctx, player.id),
    ),
    h(
      'div',
      { class: 'profile-streak' },
      h(
        'p',
        { class: 'streak-line' },
        figure,
        h('span', { class: 'muted' }, `${streak.current > 1 ? 'jours' : 'jour'} d’affilée`),
      ),
      h(
        'div',
        null,
        h(
          'ol',
          { class: 'day-grid', 'aria-label': `Les ${profile.calendar.length} derniers jours` },
          profile.calendar.map(({ date, state }) => {
            const label = `${capitalize(formatDay(date))} : ${DAY_LABELS[state]}`;
            return h('li', { class: state, title: label }, h('span', { class: 'sr-only' }, label));
          }),
        ),
        h(
          'ul',
          { class: 'day-legend', 'aria-hidden': 'true' },
          h('li', { class: 'won' }, 'Gagnée'),
          h('li', { class: 'played' }, 'Jouée'),
          h('li', { class: 'missed' }, 'Manquée'),
        ),
      ),
    ),
    h(
      'dl',
      { class: 'profile-stats' },
      stat('Meilleure série', plural(streak.best, 'jour')),
      stat('Journées gagnées', `${profile.daysWon} sur ${profile.daysPlayed}`),
      stat('Parties', String(profile.played)),
      stat('Moyenne par jeu', profile.average === null ? '–' : `${profile.average} pts`),
    ),
  );
}

function curveCard(profile: Profile): HTMLElement {
  const played = profile.curve.filter((p) => p.points !== null).length;
  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Points par jour'),
      h('span', { class: 'meta' }, '30 jours, jusqu’à hier'),
    ),
    played >= 2
      ? curveChart(profile.curve, profile.player.name)
      : emptyState({
          mood: 'search',
          title: 'Pas encore assez de journées',
          text: 'La courbe apparaît après deux journées jouées et terminées sur les 30 derniers jours.',
          compact: true,
        }),
  );
}

function levelLine(ctx: Ctx, label: string, ids: Profile['strengths']): HTMLElement | null {
  if (ids.length === 0) return null;
  const names = ids.map((id) => gameById(ctx, id)?.name ?? id).join(', ');
  return h('p', null, h('span', { class: 'muted' }, `${label} : `), names);
}

/** « 12 parties · moy. 74 (+6) » : entre parenthèses, l'écart avec la moyenne des autres. */
function averageText(game: ProfileGame): string {
  const base = `${plural(game.count, 'partie')} · moy. ${game.average}`;
  if (game.othersAverage === null) return base;
  const gap = game.average - game.othersAverage;
  return `${base} (${gap > 0 ? '+' : ''}${gap})`;
}

function gamesCard(ctx: Ctx, profile: Profile, today: string): HTMLElement {
  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Ses jeux et ses records'),
      h('span', { class: 'meta' }, 'record et rang'),
    ),
    h(
      'div',
      { class: 'levels' },
      levelLine(ctx, 'Points forts', profile.strengths),
      levelLine(ctx, 'Points faibles', profile.weaknesses),
      h('p', { class: 'sub' }, 'Entre parenthèses, l’écart avec la moyenne des autres.'),
    ),
    h(
      'ul',
      { class: 'player-records' },
      ctx.games.map((game) => {
        const mine = profile.games[game.id];
        if (!mine) {
          return h(
            'li',
            { class: 'none' },
            gameMark(game.id),
            h('span', { class: 'name' }, game.name),
            h('span', { class: 'record' }, 'Jamais joué'),
          );
        }
        const { record } = mine;
        return h(
          'li',
          null,
          gameMark(game.id),
          h('span', { class: 'name' }, game.name, h('span', { class: 'sub' }, averageText(mine))),
          h(
            'span',
            { class: 'record' },
            record.display,
            h('time', { class: 'sub', datetime: record.date }, shortDate(record.date, today)),
          ),
          h('span', { class: 'place' }, h('span', { class: 'sr-only' }, 'Rang du record'), rankBadge(record.rank)),
        );
      }),
    ),
  );
}

const FAMILIES: readonly [BadgeFamily, string, IconName][] = [
  ['regularity', 'Régularité', 'flame'],
  ['wins', 'Victoires', 'trophy'],
  ['feats', 'Exploits', 'target'],
  ['volume', 'Volume', 'layers'],
];

/** Médaille : la silhouette du cube, pleine une fois gagnée. */
function medal(glyph: IconName): HTMLElement {
  const shape = svg('svg', { viewBox: '0 0 40 44', width: 40, height: 44, 'aria-hidden': 'true' });
  shape.append(svg('path', { d: 'M20 2 37 11.5v21L20 42 3 32.5v-21Z', class: 'medal-shape' }));
  return h('span', { class: 'medal' }, shape, icon(glyph, 18));
}

function badgeState({ date, progress }: ProfileBadge, today: string): string {
  if (date) return `Gagné le ${shortDate(date, today)}`;
  return progress ? `${NUMBER.format(progress.value)} sur ${NUMBER.format(progress.target)}` : 'À gagner';
}

function badgesCard(profile: Profile, today: string): HTMLElement {
  const earned = profile.badges.filter((b) => b.date !== null).length;
  return h(
    'section',
    { class: 'card badges' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Badges'),
      h('span', { class: 'meta' }, `${earned} sur ${profile.badges.length}`),
    ),
    h(
      'div',
      { class: 'badge-families' },
      FAMILIES.map(([family, label, glyph]) =>
        h(
          'div',
          { class: 'badge-family' },
          h('h3', null, label),
          h(
            'ul',
            null,
            profile.badges
              .filter((b) => b.family === family)
              .map((badge) =>
                h(
                  'li',
                  { class: badge.date ? 'badge earned' : 'badge' },
                  medal(glyph),
                  h('span', { class: 'name' }, badge.name, h('span', { class: 'sub' }, badge.hint)),
                  h('span', { class: 'badge-state' }, badgeState(badge, today)),
                ),
              ),
          ),
        ),
      ),
    ),
  );
}

/** Joueur du groupe sans aucune partie : rien à calculer, une porte de sortie. */
function emptyProfile(ctx: Ctx, groupId: number, profile: Profile): HTMLElement {
  const isMe = profile.player.id === ctx.me?.user.id;
  return h(
    'section',
    { class: 'card' },
    emptyState({
      mood: 'sleep',
      title: isMe ? 'Tu n’as pas encore joué' : `${profile.player.name} n’a pas encore joué`,
      text: 'Courbe, série et badges apparaissent dès le premier résultat collé.',
      action: h(
        'a',
        { class: isMe ? 'btn primary' : 'btn', href: `/g/${groupId}`, 'data-link': true },
        isMe ? 'Coller un résultat' : 'Voir le classement',
      ),
    }),
  );
}

/** /g/:id/joueur/:playerId : série, courbe, jeux, badges et face-à-face d'un membre du groupe. */
export async function renderProfile(ctx: Ctx, groupId: number, playerId: number): Promise<void> {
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
  document.title = `Profil · ${group.name} · Le Kube`;
  const page = h('main', { class: 'profile-page' });

  const show = (profile: Profile): void => {
    const today = ctx.me?.today ?? me.today;
    document.title = `${profile.player.name} · ${group.name} · Le Kube`;
    const title = `Profil de ${profile.player.name}`;
    if (profile.played === 0) {
      page.replaceChildren(h('h1', { class: 'page-title' }, title), emptyProfile(ctx, group.id, profile));
      return;
    }
    page.replaceChildren(
      h('h1', { class: 'sr-only' }, title),
      summaryCard(ctx, group.id, profile),
      h(
        'div',
        { class: 'profile-cols' },
        h('div', { class: 'profile-col' }, curveCard(profile), badgesCard(profile, today)),
        h('div', { class: 'profile-col' }, duelCard(ctx, group.id, profile), gamesCard(ctx, profile, today)),
      ),
    );
  };

  const load = async (): Promise<void> => {
    page.replaceChildren(
      h(
        'div',
        { class: 'card skeleton-card', 'aria-busy': 'true' },
        h('span', { class: 'spinner' }),
        'Chargement du profil…',
      ),
    );
    try {
      const profile = await api.profile(group.id, playerId);
      // Une autre page a pu s'ouvrir pendant le chargement.
      if (page.isConnected) show(profile);
    } catch (err) {
      if (!page.isConnected) return;
      if (err instanceof ApiError && err.status === 404) {
        renderProblem(ctx, {
          mood: 'lost',
          title: 'Joueur introuvable',
          text: 'Cette personne ne fait pas partie du groupe, ou le lien est incomplet.',
        });
        return;
      }
      page.replaceChildren(
        h(
          'section',
          { class: 'card' },
          emptyState({
            mood: 'worried',
            title: 'Le profil n’a pas pu se charger',
            text: `${errorText(err)}. Vérifie ta connexion, puis réessaie.`,
            action: h('button', { class: 'btn', type: 'button', onclick: () => void load() }, 'Réessayer'),
          }),
        ),
      );
    }
  };

  mount(ctx.root, topbar(ctx, group.id, null), page);
  await load();
}
