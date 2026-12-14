/** Composants partagés : marque de jeu, états vides, thème, hors ligne. */

import type { GameId } from './api.js';
import { h, haptic } from './dom.js';
import { icon, kube, type Mood } from './icons.js';

/** Monogrammes des jeux (remplacent les emojis de l'API comme libellés). */
const MONOGRAMS: Record<GameId, string> = {
  extraplot: 'Ex',
  flagle: 'Fl',
  globle: 'Gl',
  fermi: 'Fe',
  roadle: 'Ro',
  'dailygeo-pays': 'Dg',
  bordivide: 'Bd',
  timeguessr: 'Tg',
  travle: 'Tv',
  tradle: 'Td',
};

/** Pastille carrée d'un jeu : monogramme sur la teinte du jeu. */
export function gameMark(id: GameId, size: 'sm' | 'md' = 'md'): HTMLElement {
  return h('span', { class: `mark mark-${size} g-${id}`, 'aria-hidden': 'true' }, MONOGRAMS[id] ?? '?');
}

/** État vide ou d'échec : mascotte qui vit la situation, phrase utile, action. */
export function emptyState(options: {
  mood: Mood;
  title: string;
  text?: string;
  action?: Node | null;
  size?: number;
  compact?: boolean;
}): HTMLElement {
  return h(
    'div',
    { class: options.compact ? 'empty compact' : 'empty' },
    kube(options.mood, options.size ?? (options.compact ? 56 : 96)),
    h('p', { class: 'empty-title' }, options.title),
    options.text ? h('p', { class: 'empty-text' }, options.text) : null,
    options.action ?? null,
  );
}

// ── Thème (sombre par défaut) ──────────────────────────────────────────

const THEME_KEY = 'lkg:theme';

export function storedTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: 'dark' | 'light'): void {
  document.documentElement.classList.toggle('light', theme === 'light');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'light' ? '#f5f6f8' : '#0e0f12');
}

export function themeToggle(): HTMLButtonElement {
  const button = h('button', { class: 'icon-btn', type: 'button' });
  const paint = (): void => {
    const light = storedTheme() === 'light';
    button.replaceChildren(icon(light ? 'moon' : 'sun'));
    button.setAttribute('aria-label', light ? 'Passer en thème sombre' : 'Passer en thème clair');
    button.setAttribute('data-tip', light ? 'Thème sombre' : 'Thème clair');
  };
  button.addEventListener('click', () => {
    const next = storedTheme() === 'light' ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Stockage indisponible : le thème vaut pour cette page seulement.
    }
    document.documentElement.classList.add('theme-switching');
    applyTheme(next);
    window.setTimeout(() => document.documentElement.classList.remove('theme-switching'), 250);
    haptic('light');
    paint();
  });
  paint();
  return button;
}

// ── Hors ligne ─────────────────────────────────────────────────────────

/** Bandeau en bas d'écran tant que le réseau est coupé, puis « Connexion rétablie ». */
export function watchConnection(): void {
  const text = h('span', null);
  const slot = h('span', { class: 'offline-icon' });
  const banner = h('div', { class: 'offline', role: 'status', hidden: true }, slot, text);
  document.body.append(banner);
  let hideTimer: number | undefined;
  const update = (): void => {
    window.clearTimeout(hideTimer);
    slot.replaceChildren(icon(navigator.onLine ? 'check' : 'wifiOff', 16));
    if (!navigator.onLine) {
      banner.classList.remove('back');
      text.textContent = 'Hors ligne · tes résultats ne partiront pas tant que la connexion n’est pas revenue';
      banner.hidden = false;
      haptic('error');
    } else if (!banner.hidden) {
      banner.classList.add('back');
      text.textContent = 'Connexion rétablie';
      hideTimer = window.setTimeout(() => (banner.hidden = true), 2500);
    }
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  if (!navigator.onLine) update();
}
