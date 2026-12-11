import { api, type AnalyzedItem } from '../api.js';
import { gameById, type Ctx } from '../context.js';
import { canUseClipboardApi, errorText, formatShort, h, toast } from '../dom.js';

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
    h('span', { class: 'emoji' }, game?.emoji ?? '🎮'),
    h('b', null, game?.name ?? item.game),
    item.puzzleLabel ? h('span', { class: 'muted' }, puzzleText(item.puzzleLabel)) : null,
    item.display ? h('span', null, item.display) : null,
  );
  if (item.error) {
    return h('li', { class: 'preview-item err' }, head, h('span', { class: 'preview-msg' }, item.error));
  }
  return h('li', { class: 'preview-item ok' }, head, h('span', { class: 'pts' }, `+${item.points ?? 0} pts`));
}

/** Carte « Poster mes résultats » : collage, aperçu en direct, validation. */
export function submitPanel(ctx: Ctx, onSaved: () => Promise<void>): HTMLElement {
  const textarea = h('textarea', {
    rows: 6,
    spellcheck: false,
    'aria-label': 'Texte de partage',
    placeholder: 'Flagle #1716 - 2/6 🏁\n\n🟩🟩🟨⬛⬛\n🟩🟩🟩🟩🟩',
  });
  const list = h('ul', { class: 'preview', 'aria-live': 'polite' });
  const submit = h('button', { class: 'primary', type: 'button', disabled: true }, 'Valider');
  let timer: number | undefined;
  let sequence = 0;

  const showItems = (items: AnalyzedItem[]): void => {
    list.replaceChildren(...items.map((item) => previewItem(ctx, item)));
    const ready = items.filter((i) => i.error === null).length;
    submit.disabled = ready === 0;
    submit.textContent = ready > 1 ? `Valider ${ready} résultats` : 'Valider';
  };

  const refreshPreview = async (): Promise<void> => {
    const text = textarea.value.trim();
    const current = ++sequence;
    if (!text) {
      list.replaceChildren();
      submit.disabled = true;
      return;
    }
    try {
      const { items } = await api.preview(text);
      if (current === sequence) showItems(items);
    } catch (err) {
      if (current !== sequence) return;
      list.replaceChildren(h('li', { class: 'preview-item err' }, h('span', { class: 'preview-msg' }, errorText(err))));
      submit.disabled = true;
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
      class: 'ghost',
      type: 'button',
      hidden: !canUseClipboardApi(),
      onclick: async () => {
        try {
          textarea.value = await navigator.clipboard.readText();
          await refreshPreview();
        } catch {
          textarea.focus();
          toast('Accès au presse-papiers refusé : colle avec Ctrl+V.', 'error');
        }
      },
    },
    '📋 Coller',
  );

  submit.addEventListener('click', async () => {
    submit.disabled = true;
    try {
      const { created, rejected } = await api.submit(textarea.value);
      if (created.length > 0) {
        const total = created.reduce((sum, s) => sum + s.points, 0);
        toast(
          `${created.length} résultat${created.length > 1 ? 's' : ''} enregistré${created.length > 1 ? 's' : ''} · +${total} pts`,
        );
      }
      if (rejected.length === 0) {
        textarea.value = '';
        list.replaceChildren();
        submit.textContent = 'Valider';
      } else {
        showItems(rejected);
      }
      await onSaved();
    } catch (err) {
      toast(errorText(err), 'error');
      submit.disabled = false;
    }
  });

  return h(
    'section',
    { class: 'card submit-card' },
    h('h2', null, 'Poster mes résultats'),
    h('p', { class: 'muted small' }, 'Colle le texte du bouton « Partager ». Tu peux coller tous tes jeux d’un coup.'),
    textarea,
    list,
    h('div', { class: 'row' }, paste, submit),
  );
}
