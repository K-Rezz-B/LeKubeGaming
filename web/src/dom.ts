/**
 * Petites aides DOM. Tout le texte passe par des nœuds texte (jamais innerHTML) :
 * un pseudo ou un nom de groupe ne peut pas injecter de HTML.
 */

import { icon, type IconName } from './icons.js';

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

/** Remplace le contenu de la racine ; le nouveau contenu entre en fondu (classe .enter). */
export function mount(root: HTMLElement, ...nodes: Node[]): void {
  root.replaceChildren(...nodes);
  root.classList.remove('enter');
  void root.offsetWidth; // relance l'animation d'entrée
  root.classList.add('enter');
}

const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── Retour haptique (Android ; iOS l'ignore) ────────────────────────────

const PATTERNS: Record<'light' | 'medium' | 'success' | 'error', VibratePattern> = {
  light: 8,
  medium: 16,
  success: [12, 40, 18],
  error: [30, 50, 30],
};

export function haptic(kind: keyof typeof PATTERNS): void {
  if (!matchMedia('(pointer: coarse)').matches || reducedMotion() || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate(PATTERNS[kind]);
}

// ── Toasts ─────────────────────────────────────────────────────────────

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastOptions {
  /** Bouton d'action (ex. « Annuler ») ; le toast se ferme après le clic. */
  action?: { label: string; run: () => void };
  /** Durée : courte (3,5 s) ou longue (6 s, défaut des erreurs et des annulations). */
  long?: boolean;
}

const TOAST_ICON: Record<ToastKind, IconName> = { info: 'info', success: 'check', error: 'alert' };

function toastHost(): HTMLElement {
  let host = document.getElementById('toasts');
  if (!host) {
    host = h('div', { id: 'toasts', class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  return host;
}

/** Affiche un toast ; renvoie la fonction qui le ferme. */
export function toast(message: string, kind: ToastKind = 'success', options: ToastOptions = {}): () => void {
  const long = options.long ?? (kind === 'error' || options.action !== undefined);
  const duration = long ? 6000 : 3500;
  const el = h(
    'div',
    { class: `toast ${kind}` },
    h('span', { class: 'toast-icon' }, icon(TOAST_ICON[kind], 16)),
    h('span', { class: 'toast-text' }, message),
    options.action
      ? h(
          'button',
          {
            class: 'toast-action',
            type: 'button',
            onclick: () => {
              options.action?.run();
              close();
            },
          },
          options.action.label,
        )
      : null,
    h(
      'button',
      { class: 'toast-close', type: 'button', 'aria-label': 'Fermer', onclick: () => close() },
      icon('close', 14),
    ),
    h('span', { class: `toast-timer ${long ? 'long' : 'short'}` }),
  );
  let closed = false;
  const timer = window.setTimeout(() => close(), duration);
  function close(): void {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    el.classList.add('out');
    window.setTimeout(() => el.remove(), reducedMotion() ? 0 : 220);
  }
  const host = toastHost();
  if (host.childElementCount >= 3) host.firstElementChild?.remove();
  host.append(el);
  haptic(kind === 'error' ? 'error' : 'light');
  return close;
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message.replace(/[.!]+$/, '') : 'Une erreur est survenue';
}

/** Bouton en attente : désactivé, libellé d'attente et indicateur. Renvoie la fonction qui le restaure. */
export function busy(button: HTMLButtonElement, label: string): () => void {
  const previous = [...button.childNodes];
  button.disabled = true;
  button.classList.add('is-busy');
  button.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), label);
  return () => {
    button.classList.remove('is-busy');
    button.replaceChildren(...previous);
    button.disabled = false;
  };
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

/** Copie un texte ; le bouton passe brièvement en « Copié » avec une coche. */
export async function copyText(text: string, input?: HTMLInputElement, button?: HTMLButtonElement): Promise<void> {
  try {
    if (canUseClipboardApi()) await navigator.clipboard.writeText(text);
    else if (!legacyCopy(text, input)) throw new Error('copie refusée');
    if (button && !button.classList.contains('is-done')) {
      const previous = [...button.childNodes];
      button.classList.add('is-done');
      button.replaceChildren(icon('check', 16), 'Copié');
      window.setTimeout(() => {
        button.classList.remove('is-done');
        button.replaceChildren(...previous);
      }, 1600);
      haptic('light');
    } else if (!button) {
      toast('Lien copié');
    }
  } catch {
    input?.select();
    toast(
      input
        ? 'Copie automatique impossible : le lien est sélectionné, fais Ctrl+C'
        : 'Copie impossible dans ce navigateur',
      'error',
    );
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
      h(
        'button',
        { class: 'icon-btn', type: 'button', 'aria-label': 'Fermer', onclick: () => dialog.close() },
        icon('close'),
      ),
    ),
    ...content,
  );
  dialog.addEventListener('close', () => dialog.remove());
  // Clic sur le voile : ferme.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Confirmation explicite (remplace confirm()) : titre qui nomme l'objet, conséquence, bouton au nom de l'action. */
export function confirmDialog(options: {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    const ok = h(
      'button',
      {
        class: options.danger ? 'btn danger' : 'btn primary',
        type: 'button',
        onclick: () => {
          answer = true;
          dialog.close();
        },
      },
      options.confirm,
    );
    const dialog = openDialog(
      options.title,
      h('p', { class: 'dialog-text' }, options.body),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Annuler'),
        ok,
      ),
    );
    dialog.addEventListener('close', () => resolve(answer));
    ok.focus();
  });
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

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function relativeDay(iso: string, today: string): string {
  if (iso === today) return 'Aujourd’hui';
  if (iso === addDays(today, -1)) return 'Hier';
  return capitalize(formatDay(iso));
}

/** Fait défiler un nombre jusqu'à sa valeur. */
export function countUp(el: HTMLElement, to: number, from = 0, ms = 700): void {
  if (reducedMotion() || to === from) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
