import { api, type AnalyzedItem, type BrokenRecord, type NewBadge } from '../api.js';
import { gameById, type Ctx } from '../context.js';
import { busy, canUseClipboardApi, errorText, formatShort, h, haptic, toast } from '../dom.js';
import { icon } from '../icons.js';
import { gameMark } from '../ui.js';
import { profilePath } from './players.js';

const PREVIEW_DELAY_MS = 350;

/** « 2026-11-25 » → « 25 nov. » ; « #1716 » inchangé. */
export function puzzleText(label: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(label) ? formatShort(label) : label;
}

function previewItem(ctx: Ctx, item: AnalyzedItem): HTMLElement {
  const game = gameById(ctx, item.game);
  const head = h(
    'span',
    { class: 'preview-head' },
    gameMark(item.game, 'sm'),
    h('span', { class: 'preview-name' }, game?.name ?? item.game),
    item.puzzleLabel ? h('span', { class: 'meta' }, puzzleText(item.puzzleLabel)) : null,
    item.display ? h('span', { class: 'preview-res' }, item.display) : null,
  );
  if (item.error) {
    return h(
      'li',
      { class: 'preview-item err' },
      head,
      h('span', { class: 'preview-msg' }, icon('alert', 14), item.error),
    );
  }
  return h('li', { class: 'preview-item ok' }, head, h('span', { class: 'pts' }, `+${item.points ?? 0}`));
}

/** Annonce les records battus, avec un lien vers la page des records. */
function announceRecords(ctx: Ctx, groupId: number, records: BrokenRecord[]): void {
  const announce = (scope: BrokenRecord['scope'], label: string): void => {
    const games = records.filter((r) => r.scope === scope).map((r) => gameById(ctx, r.game)?.name ?? r.game);
    if (games.length === 0) return;
    toast(`${label} : ${games.join(', ')}`, 'success', {
      action: { label: 'Voir', run: () => ctx.navigate(`/g/${groupId}/records`) },
    });
  };
  announce('personal', 'Ton record est battu');
  announce('group', 'Nouveau record du groupe');
}

function announceBadges(ctx: Ctx, groupId: number, badges: NewBadge[]): void {
  const me = ctx.me;
  if (!me || badges.length === 0) return;
  const label = badges.length > 1 ? 'Badges gagnés' : 'Badge gagné';
  toast(`${label} : ${badges.map((b) => b.name).join(', ')}`, 'success', {
    action: { label: 'Voir', run: () => ctx.navigate(profilePath(groupId, me.user.id)) },
  });
}

/** Carte « Coller mes résultats » : collage, aperçu en direct, validation. */
export function submitPanel(ctx: Ctx, groupId: number, onSaved: () => Promise<void>): HTMLElement {
  const textarea = h('textarea', {
    rows: 5,
    spellcheck: false,
    id: 'share-text',
    placeholder: 'Flagle #1716 - 2/6\n🟩🟩🟨⬛⬛\n🟩🟩🟩🟩🟩',
  });
  const list = h('ul', { class: 'preview', 'aria-live': 'polite' });
  const status = h('p', { class: 'submit-status meta' }, 'Un ou plusieurs jeux d’un coup');
  const submit = h('button', { class: 'btn primary', type: 'button', disabled: true }, 'Valider');
  let timer: number | undefined;
  let sequence = 0;

  const setSubmitLabel = (ready: number): void => {
    submit.disabled = ready === 0;
    submit.textContent = ready > 1 ? `Valider ${ready} résultats` : 'Valider';
  };

  const showItems = (items: AnalyzedItem[]): void => {
    list.replaceChildren(...items.map((item) => previewItem(ctx, item)));
    const ready = items.filter((i) => i.error === null);
    const total = ready.reduce((sum, i) => sum + (i.points ?? 0), 0);
    setSubmitLabel(ready.length);
    status.textContent =
      items.length === 0
        ? 'Aucun jeu reconnu dans ce texte'
        : ready.length === 0
          ? 'Rien à valider'
          : `${ready.length} résultat${ready.length > 1 ? 's' : ''} prêt${ready.length > 1 ? 's' : ''} · +${total} pts`;
  };

  const reset = (): void => {
    list.replaceChildren();
    setSubmitLabel(0);
    status.textContent = 'Un ou plusieurs jeux d’un coup';
  };

  const refreshPreview = async (): Promise<void> => {
    const text = textarea.value.trim();
    const current = ++sequence;
    if (!text) {
      reset();
      return;
    }
    status.textContent = 'Analyse…';
    try {
      const { items } = await api.preview(text);
      if (current === sequence) showItems(items);
    } catch (err) {
      if (current !== sequence) return;
      list.replaceChildren(
        h('li', { class: 'preview-item err' }, h('span', { class: 'preview-msg' }, icon('alert', 14), errorText(err))),
      );
      setSubmitLabel(0);
      status.textContent = 'Analyse impossible';
    }
  };

  textarea.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refreshPreview(), PREVIEW_DELAY_MS);
  });

  // Lire le presse-papiers exige HTTPS ou localhost : via http://<ip-du-pc>, on colle avec Ctrl+V.
  const paste = h(
    'button',
    {
      class: 'btn',
      type: 'button',
      hidden: !canUseClipboardApi(),
      onclick: async () => {
        try {
          textarea.value = await navigator.clipboard.readText();
          haptic('light');
          await refreshPreview();
        } catch {
          textarea.focus();
          toast('Accès au presse-papiers refusé : colle avec Ctrl+V', 'error');
        }
      },
    },
    icon('paste', 16),
    'Coller',
  );

  submit.addEventListener('click', async () => {
    const restore = busy(submit, 'Enregistrement…');
    try {
      const { created, rejected, records, badges } = await api.submit(textarea.value, groupId);
      if (created.length > 0) {
        const total = created.reduce((sum, s) => sum + s.points, 0);
        haptic('success');
        toast(
          `${created.length} résultat${created.length > 1 ? 's' : ''} enregistré${created.length > 1 ? 's' : ''} · +${total} pts`,
        );
        announceRecords(ctx, groupId, records);
        announceBadges(ctx, groupId, badges);
      }
      restore();
      if (rejected.length === 0) {
        textarea.value = '';
        reset();
      } else {
        showItems(rejected);
        if (created.length === 0) toast('Aucun résultat enregistré : regarde le détail sous le texte', 'error');
      }
      await onSaved();
    } catch (err) {
      restore();
      toast(errorText(err), 'error');
    }
  });

  return h(
    'section',
    { class: 'card submit-card' },
    h('div', { class: 'card-head' }, h('h2', null, h('label', { for: 'share-text' }, 'Coller mes résultats'))),
    h('p', { class: 'muted small' }, 'Le texte du bouton « Partager » de ton jeu, tel quel.'),
    textarea,
    list,
    h('div', { class: 'submit-row' }, status, h('div', { class: 'row' }, paste, submit)),
  );
}
