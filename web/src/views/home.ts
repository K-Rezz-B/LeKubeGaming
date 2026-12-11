import { api } from '../api.js';
import type { Ctx } from '../context.js';
import { errorText, h, mount } from '../dom.js';
import { brand, groupForm, topbar } from './layout.js';

export function gameChips(ctx: Ctx): HTMLElement {
  return h(
    'ul',
    { class: 'game-chips' },
    ctx.games.map((g) => h('li', { class: `chip game-${g.id}` }, `${g.emoji} ${g.name}`)),
  );
}

/** Formulaire de pseudo, réutilisé par l'accueil et la page d'invitation. */
export function nameForm(submitLabel: string, onCreated: () => Promise<void>): HTMLFormElement {
  const input = h('input', {
    name: 'name',
    required: true,
    minlength: 2,
    maxlength: 24,
    placeholder: 'Ton pseudo',
    autocomplete: 'nickname',
    autofocus: true,
  });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { class: 'primary', type: 'submit' }, submitLabel);
  const form = h('form', { class: 'stack' }, h('label', null, 'Choisis ton pseudo', input), button, error);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    error.textContent = '';
    try {
      await api.createSession(input.value);
      await onCreated();
    } catch (err) {
      error.textContent = errorText(err);
      button.disabled = false;
    }
  });
  return form;
}

/** Première visite : choix du pseudo. */
export function renderWelcome(ctx: Ctx): void {
  mount(
    ctx.root,
    h(
      'main',
      { class: 'center' },
      h(
        'section',
        { class: 'card hero' },
        brand(),
        h('h1', null, 'Le classement de vos jeux du jour'),
        h(
          'p',
          { class: 'muted' },
          'Joue, colle ton résultat, compare avec ta bande. Chaque jeu rapporte jusqu’à 100 points.',
        ),
        gameChips(ctx),
        nameForm('C’est parti', async () => {
          await ctx.refreshMe();
          ctx.navigate('/', { replace: true });
        }),
        h(
          'p',
          { class: 'muted small' },
          'Tu as reçu un lien d’invitation ? Ouvre-le directement pour rejoindre le groupe.',
        ),
      ),
    ),
  );
}

/** Joueur sans groupe : on l'invite à en créer un. */
export function renderFirstGroup(ctx: Ctx): void {
  const name = ctx.me?.user.name ?? '';
  mount(
    ctx.root,
    topbar(ctx),
    h(
      'main',
      { class: 'center' },
      h(
        'section',
        { class: 'card hero' },
        h('h1', null, `Salut ${name} 👋`),
        h('p', { class: 'muted' }, 'Crée un groupe pour ta bande, puis envoie-leur le lien d’invitation.'),
        groupForm(ctx),
        h(
          'p',
          { class: 'muted small' },
          'Ou ouvre le lien d’invitation qu’on t’a envoyé pour rejoindre un groupe existant.',
        ),
      ),
    ),
  );
}
