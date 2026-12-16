import { api, type Group, type Score, type User } from '../api.js';
import { gameById, type Ctx } from '../context.js';
import { busy, confirmDialog, copyText, errorText, formatShort, h, haptic, toast } from '../dom.js';
import { icon } from '../icons.js';
import { emptyState, gameMark } from '../ui.js';
import { playerLink } from './players.js';
import { puzzleText } from './submit.js';

/** « Jeux du jour » : lien vers chaque jeu et état de ma partie du jour. */
export function todayPanel(ctx: Ctx, myScores: Score[], today: string): HTMLElement {
  const done = ctx.games.filter((g) => myScores.some((s) => s.game === g.id && s.puzzleDate === today)).length;
  const total = ctx.games.length;
  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Jeux du jour'),
      h('span', { class: 'meta' }, `${done} sur ${total} joués`),
    ),
    h(
      'div',
      { class: 'progress', role: 'presentation' },
      h('span', { class: `fill w${Math.round((done / Math.max(total, 1)) * 20)}` }),
    ),
    h(
      'ul',
      { class: 'today-list' },
      ctx.games.map((game) => {
        const mine = myScores.find((s) => s.game === game.id && s.puzzleDate === today);
        return h(
          'li',
          { class: mine ? 'done' : null },
          gameMark(game.id),
          h('span', { class: 'name' }, game.name),
          mine
            ? h(
                'span',
                { class: 'status' },
                h('span', { class: 'res' }, mine.display),
                h('span', { class: 'pts' }, `${mine.points}`),
                icon('check', 16),
              )
            : h(
                'a',
                { href: game.url, target: '_blank', rel: 'noopener noreferrer', class: 'text-link' },
                'Jouer',
                icon('external', 14),
              ),
        );
      }),
    ),
  );
}

/** Lien d'invitation : copie, partage natif, régénération (propriétaire). */
export function invitePanel(group: Group, members: User[], onRegenerated: () => Promise<void>): HTMLElement {
  const url = `${location.origin}/join/${group.inviteCode}`;
  const input = h('input', { readonly: true, value: url, class: 'mono', 'aria-label': 'Lien d’invitation' });
  const copy = h('button', { class: 'btn primary', type: 'button' }, icon('copy', 16), 'Copier');
  copy.addEventListener('click', () => void copyText(url, input, copy));
  const actions = h('div', { class: 'row wrap' });

  if (typeof navigator.share === 'function') {
    actions.append(
      h(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () =>
            navigator
              .share({
                title: `Le Kube · ${group.name}`,
                text: `Rejoins « ${group.name} » pour comparer nos scores des jeux du jour`,
                url,
              })
              .catch(() => undefined),
        },
        icon('share', 16),
        'Partager',
      ),
    );
  }
  if (group.isOwner) {
    const regen = h('button', { class: 'btn ghost', type: 'button' }, icon('refresh', 16), 'Nouveau lien');
    regen.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `Changer le lien de « ${group.name} » ?`,
        body: 'L’ancien lien ne fonctionnera plus. Les membres actuels restent dans le groupe.',
        confirm: 'Générer un nouveau lien',
      });
      if (!ok) return;
      const restore = busy(regen, 'Génération…');
      try {
        await api.regenerateInvite(group.id);
        await onRegenerated();
        toast('Nouveau lien d’invitation prêt · l’ancien ne marche plus');
      } catch (err) {
        restore();
        toast(errorText(err), 'error');
      }
    });
    actions.append(regen);
  }

  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Inviter'),
      h('span', { class: 'meta' }, `${members.length} membre${members.length > 1 ? 's' : ''}`),
    ),
    h('p', { class: 'muted small' }, `Toute personne qui ouvre ce lien peut rejoindre « ${group.name} ».`),
    h('div', { class: 'copy-row' }, input, copy),
    actions.childElementCount > 0 ? actions : null,
    h(
      'ul',
      { class: 'members', 'aria-label': 'Membres' },
      members.map((m) =>
        h(
          'li',
          null,
          h('span', { class: 'avatar sm', 'aria-hidden': 'true' }, m.name.charAt(0).toUpperCase()),
          playerLink(group.id, m),
        ),
      ),
    ),
  );
}

// ── Suppression annulable ──────────────────────────────────────────────
// L'API supprime pour de bon : on attend quelques secondes avant d'appeler DELETE, le temps
// de pouvoir annuler. Si la page se ferme entre-temps, la suppression part quand même.

const UNDO_MS = 6000;
const pendingDeletes = new Map<number, number>();

window.addEventListener('pagehide', () => {
  for (const [id, timer] of pendingDeletes) {
    window.clearTimeout(timer);
    void fetch(`/api/scores/${id}`, { method: 'DELETE', credentials: 'same-origin', keepalive: true });
  }
  pendingDeletes.clear();
});

const HISTORY_PREVIEW = 8;

/** Mes derniers résultats, avec suppression annulable (erreur de collage). */
export function historyPanel(ctx: Ctx, allScores: Score[], onDeleted: () => Promise<void>): HTMLElement {
  const scores = allScores.filter((s) => !pendingDeletes.has(s.id));
  const list = h('ul', { class: 'history-list' });
  let expanded = false;
  const more = h('button', { class: 'btn ghost sm block', type: 'button' });

  const row = (s: Score): HTMLElement => {
    const game = gameById(ctx, s.game);
    const name = game?.name ?? s.game;
    const li: HTMLElement = h(
      'li',
      null,
      gameMark(s.game, 'sm'),
      h(
        'span',
        { class: 'h-main' },
        h('span', { class: 'h-name' }, name, h('span', { class: 'meta' }, puzzleText(s.puzzleLabel))),
        h('span', { class: 'h-res' }, s.display),
      ),
      h('span', { class: 'h-date meta' }, formatShort(s.puzzleDate)),
      h('span', { class: 'pts' }, s.points),
      h(
        'button',
        {
          class: 'icon-btn sm',
          type: 'button',
          'aria-label': `Supprimer ${name} ${s.puzzleLabel}`,
          onclick: () => {
            li.classList.add('leaving');
            window.setTimeout(() => (li.hidden = true), 180);
            haptic('medium');
            const timer = window.setTimeout(async () => {
              pendingDeletes.delete(s.id);
              try {
                await api.deleteScore(s.id);
              } catch (err) {
                toast(`Suppression de ${name} impossible : ${errorText(err)}`, 'error');
              }
              await onDeleted();
            }, UNDO_MS);
            pendingDeletes.set(s.id, timer);
            toast(`${name} ${puzzleText(s.puzzleLabel)} supprimé`, 'info', {
              action: {
                label: 'Annuler',
                run: () => {
                  window.clearTimeout(timer);
                  pendingDeletes.delete(s.id);
                  li.hidden = false;
                  li.classList.remove('leaving');
                  toast(`${name} ${puzzleText(s.puzzleLabel)} restauré`);
                },
              },
            });
          },
        },
        icon('trash', 16),
      ),
    );
    return li;
  };

  const paint = (): void => {
    const shown = expanded ? scores : scores.slice(0, HISTORY_PREVIEW);
    list.replaceChildren(...shown.map(row));
    more.hidden = scores.length <= HISTORY_PREVIEW;
    more.textContent = expanded ? 'Afficher moins' : `Afficher les ${scores.length}`;
  };
  more.addEventListener('click', () => {
    expanded = !expanded;
    paint();
  });
  paint();

  return h(
    'section',
    { class: 'card history' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', null, 'Mes derniers résultats'),
      h('span', { class: 'meta' }, String(scores.length)),
    ),
    scores.length === 0
      ? emptyState({
          mood: 'idle',
          title: 'Rien pour l’instant',
          text: 'Colle le texte de partage de ton premier jeu, il apparaîtra ici.',
          compact: true,
        })
      : list,
    more,
  );
}
