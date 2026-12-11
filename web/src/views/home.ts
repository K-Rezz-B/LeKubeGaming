import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { busy, errorText, h, mount } from '../dom.js';
import { kube } from '../icons.js';
import { gameMark } from '../ui.js';
import { brand, groupForm, topbar } from './layout.js';

/** Liste sobre des jeux suivis (pastille + nom). */
export function gameChips(ctx: Ctx): HTMLElement {
  return h(
    'ul',
    { class: 'game-chips', 'aria-label': 'Jeux pris en compte' },
    ctx.games.map((g) => h('li', null, gameMark(g.id, 'sm'), g.name)),
  );
}

/** Formulaire de pseudo, réutilisé par l'accueil et la page d'invitation. */
export function nameForm(submitLabel: string, onCreated: () => Promise<void>): HTMLFormElement {
  const input = h('input', {
    name: 'name',
    required: true,
    minlength: 2,
    maxlength: 24,
    placeholder: 'Ex. Kyky',
    autocomplete: 'nickname',
    autofocus: true,
  });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { class: 'btn primary block lg', type: 'submit' }, submitLabel);
  const form = h(
    'form',
    { class: 'stack' },
    h(
      'label',
      { class: 'field' },
      h('span', { class: 'field-label' }, 'Ton pseudo'),
      input,
      h('span', { class: 'field-hint' }, '2 à 24 caractères, visible par ton groupe'),
    ),
    error,
    button,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const restore = busy(button, 'Un instant…');
    error.textContent = '';
    try {
      await api.createSession(input.value);
      await onCreated();
    } catch (err) {
      error.textContent = errorText(err);
      input.focus();
      restore();
    }
  });
  return form;
}

/** Aperçu décoratif du classement (données d'exemple), le « moment » de l'accueil. */
function boardPreview(ctx: Ctx): HTMLElement {
  const rows: [string, number, number][] = [
    ['Seb', 612, 7],
    ['Kyky', 587, 7],
    ['Yolo', 540, 6],
    ['Machin', 402, 5],
  ];
  const games = ctx.games.slice(0, 4);
  return h(
    'div',
    { class: 'preview-board', 'aria-hidden': 'true' },
    h(
      'div',
      { class: 'preview-board-head' },
      h('span', null, 'Aujourd’hui'),
      h('span', { class: 'meta' }, `${ctx.games.length * 100} pts max`),
    ),
    h(
      'ol',
      null,
      rows.map(([name, total, played], i) =>
        h(
          'li',
          { class: i === 0 ? 'lead' : null },
          h('span', { class: 'rank' }, String(i + 1)),
          h('span', { class: 'name' }, name),
          h(
            'span',
            { class: 'marks' },
            games.slice(0, Math.min(4, played)).map((g) => gameMark(g.id, 'sm')),
          ),
          h('span', { class: 'total' }, String(total)),
        ),
      ),
    ),
    h('div', { class: 'preview-kube' }, kube('happy', 72)),
  );
}

/** Première visite : choix du pseudo. */
export function renderWelcome(ctx: Ctx): void {
  document.title = 'Le Kube';
  mount(
    ctx.root,
    h(
      'main',
      { class: 'welcome' },
      h(
        'section',
        { class: 'welcome-text' },
        brand(),
        h('h1', null, 'Le classement des jeux du matin, entre collègues'),
        h(
          'p',
          { class: 'lead-text' },
          'Joue, colle le texte « Partager » de ton jeu, et compare avec ta bande. Chaque jeu rapporte jusqu’à 100 points.',
        ),
        gameChips(ctx),
        nameForm('Commencer', async () => {
          await ctx.refreshMe();
          ctx.navigate('/', { replace: true });
        }),
        h('p', { class: 'hint' }, 'Tu as reçu un lien d’invitation ? Ouvre-le directement pour rejoindre le groupe.'),
      ),
      h('section', { class: 'welcome-visual' }, boardPreview(ctx)),
    ),
  );
}

/** Joueur sans groupe : on l'invite à en créer un. */
export function renderFirstGroup(ctx: Ctx): void {
  document.title = 'Crée ton groupe · Le Kube';
  mount(
    ctx.root,
    topbar(ctx),
    h(
      'main',
      { class: 'center' },
      h(
        'section',
        { class: 'card narrow' },
        kube('idle', 72),
        h('h1', { class: 'page-title' }, 'Crée le groupe de ta bande'),
        h(
          'p',
          { class: 'muted' },
          'Ensuite, envoie-leur le lien d’invitation. Ou ouvre le lien qu’on t’a envoyé pour rejoindre un groupe existant.',
        ),
        groupForm(ctx),
      ),
    ),
  );
}
