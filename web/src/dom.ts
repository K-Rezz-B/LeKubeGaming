/**
 * Petites aides DOM. Tout le texte passe par des nœuds texte (jamais innerHTML) :
 * un pseudo ou un nom de groupe ne peut pas injecter de HTML.
 */

type Child = Node | string | number | null | undefined | false;
type AttrValue = string | number | boolean | null | undefined | ((event: Event) => void);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> | null = null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') el.addEventListener(key.replace(/^on/, ''), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function mount(root: HTMLElement, ...nodes: Node[]): void {
  root.replaceChildren(...nodes);
}

let toastTimer: number | undefined;

export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${kind}`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.className = 'toast'), 4000);
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Une erreur est survenue.';
}

/** L'API presse-papiers n'existe qu'en HTTPS ou sur localhost (pas via http://<ip-du-pc>). */
export const canUseClipboardApi = (): boolean => window.isSecureContext && navigator.clipboard !== undefined;

/** Copie de repli pour le HTTP sur réseau local : sélection + execCommand (obsolète mais seul moyen ici). */
function legacyCopy(text: string, input?: HTMLInputElement): boolean {
  const field = input ?? h('textarea', { readonly: true, class: 'offscreen' });
  if (!input) {
    field.value = text;
    document.body.append(field);
  }
  field.select();
  const ok = document.execCommand('copy');
  if (!input) field.remove();
  return ok;
}

export async function copyText(text: string, input?: HTMLInputElement): Promise<void> {
  try {
    if (canUseClipboardApi()) await navigator.clipboard.writeText(text);
    else if (!legacyCopy(text, input)) throw new Error('copie refusée');
    toast('Lien copié !');
  } catch {
    input?.select();
    toast('Copie automatique impossible : fais Ctrl+C.', 'error');
  }
}

/** Fenêtre modale native (<dialog>). Se retire du DOM à la fermeture. */
export function openDialog(title: string, ...content: Node[]): HTMLDialogElement {
  const dialog = h(
    'dialog',
    { class: 'dialog' },
    h(
      'div',
      { class: 'dialog-head' },
      h('h2', null, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Fermer', onclick: () => dialog.close() }, '✕'),
    ),
    ...content,
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// ── Dates (ISO AAAA-MM-JJ, sans fuseau) ─────────────────────────────────

const utc = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

const fmtDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function addDays(iso: string, days: number): string {
  return new Date(utc(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

export const formatDay = (iso: string): string => fmtDay.format(utc(iso));
export const formatShort = (iso: string): string => fmtShort.format(utc(iso));
export const formatMonth = (iso: string): string => fmtMonth.format(utc(iso));

export function relativeDay(iso: string, today: string): string {
  if (iso === today) return 'Aujourd’hui';
  if (iso === addDays(today, -1)) return 'Hier';
  const label = formatDay(iso);
  return label.charAt(0).toUpperCase() + label.slice(1);
}
