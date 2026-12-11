import { api, type Group, type Score, type User } from '../api.js';
import { gameById, type Ctx } from '../context.js';
import { copyText, errorText, formatShort, h, toast } from '../dom.js';

/** « Jeux du jour » : lien vers chaque jeu et état de ma partie du jour. */
export function todayPanel(ctx: Ctx, myScores: Score[], today: string): HTMLElement {
  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Jeux du jour'),
    h(
      'ul',
      { class: 'today-list' },
      ctx.games.map((game) => {
        const mine = myScores.find((s) => s.game === game.id && s.puzzleDate === today);
        return h(
          'li',
          { class: `game-${game.id}${mine ? ' done' : ''}` },
          h('span', { class: 'emoji' }, game.emoji),
          h('span', { class: 'name' }, game.name),
          mine
            ? h('span', { class: 'status' }, `✅ ${mine.display} · ${mine.points} pts`)
            : h('a', { href: game.url, target: '_blank', rel: 'noopener noreferrer', class: 'play' }, 'Jouer ↗'),
        );
      }),
    ),
  );
}

/** Lien d'invitation : copie, partage natif, régénération (propriétaire). */
export function invitePanel(group: Group, members: User[], onRegenerated: () => Promise<void>): HTMLElement {
  const url = `${location.origin}/join/${group.inviteCode}`;
  const input = h('input', { readonly: true, value: url, class: 'mono', 'aria-label': 'Lien d’invitation' });
  const actions = h('div', { class: 'row' });

  if (typeof navigator.share === 'function') {
    actions.append(
      h(
        'button',
        {
          class: 'ghost',
          onclick: () =>
            navigator
              .share({
                title: `Le Kube Gaming · ${group.name}`,
                text: `Rejoins « ${group.name} » pour comparer nos scores Extraplot, Flagle, Globle, Fermi, Roadle, DailyGeo et Bordivide !`,
                url,
              })
              .catch(() => undefined),
        },
        '📤 Partager',
      ),
    );
  }
  if (group.isOwner) {
    actions.append(
      h(
        'button',
        {
          class: 'ghost',
          title: 'L’ancien lien cessera de fonctionner',
          onclick: async () => {
            if (!confirm('Générer un nouveau lien ? L’ancien ne fonctionnera plus (les membres actuels restent).'))
              return;
            try {
              await api.regenerateInvite(group.id);
              await onRegenerated();
              toast('Nouveau lien d’invitation généré.');
            } catch (err) {
              toast(errorText(err), 'error');
            }
          },
        },
        '🔄 Nouveau lien',
      ),
    );
  }

  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Inviter des joueurs'),
    h('p', { class: 'muted small' }, `Toute personne qui ouvre ce lien peut rejoindre « ${group.name} ».`),
    h(
      'div',
      { class: 'copy-row' },
      input,
      h('button', { class: 'primary', onclick: () => copyText(url, input) }, 'Copier'),
    ),
    actions.childElementCount > 0 ? actions : null,
    h(
      'p',
      { class: 'members' },
      h('b', null, `👥 ${members.length} membre${members.length > 1 ? 's' : ''} : `),
      members.map((m) => m.name).join(', '),
    ),
  );
}

/** Mes derniers résultats, avec suppression (erreur de collage). */
export function historyPanel(ctx: Ctx, scores: Score[], onDeleted: () => Promise<void>): HTMLElement {
  return h(
    'details',
    { class: 'card history' },
    h('summary', null, h('h2', null, `Mes derniers résultats (${scores.length})`)),
    scores.length === 0
      ? h('p', { class: 'empty-state' }, 'Rien pour l’instant.')
      : h(
          'ul',
          { class: 'history-list' },
          scores.map((s) => {
            const game = gameById(ctx, s.game);
            return h(
              'li',
              null,
              h('span', { class: 'date' }, formatShort(s.puzzleDate)),
              h('span', { class: 'emoji', title: game?.name ?? s.game }, game?.emoji ?? '🎮'),
              h('span', { class: 'res' }, s.display),
              h('span', { class: 'pts' }, `${s.points} pts`),
              h(
                'button',
                {
                  class: 'icon-btn',
                  'aria-label': 'Supprimer ce résultat',
                  title: 'Supprimer',
                  onclick: async () => {
                    if (!confirm(`Supprimer ${game?.name ?? s.game} ${s.puzzleLabel} (${s.display}) ?`)) return;
                    try {
                      await api.deleteScore(s.id);
                      await onDeleted();
                      toast('Résultat supprimé.');
                    } catch (err) {
                      toast(errorText(err), 'error');
                    }
                  },
                },
                '🗑',
              ),
            );
          }),
        ),
  );
}
