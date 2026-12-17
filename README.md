# Le Kube Gaming · Leaderboard

Classement entre collègues des jeux quotidiens **Extraplot**, **Flagle**, **Globle**, **Fermi**, **Roadle**,
**DailyGeo Pays**, **Bordivide**, **Flagments**, **Travle** et **Tradle** : chacun colle le texte « Partager » de son jeu, l'app le reconnaît, le
convertit en points (0-100 par jeu) et affiche le classement du groupe par jour, semaine, mois ou depuis le début. On
invite les autres avec un lien de partage.

L'app tourne sur **ton PC** ; tes collègues s'y connectent par le réseau local. Les données sont dans un simple fichier
JSON (`data/leaderboard.json`).

## Démarrer

Prérequis : **Node.js 24+** (exécute le TypeScript directement, sans compilation côté serveur).

```bash
npm ci            # 1. installer
npm run build     # 2. compiler le front (web/src → public/js)
npm start         # 3. lancer
```

Au démarrage, la ligne de log `leaderboard démarré` liste dans `urls` les adresses à utiliser, par exemple
`http://localhost:3000` pour toi et `http://192.168.1.42:3000` pour tes collègues.

## Partager avec les collègues

1. Lance `npm start` et garde la fenêtre ouverte : l'app s'arrête quand tu la fermes ou que le PC se met en veille.
2. Au premier lancement, Windows demande d'autoriser **Node.js** dans le pare-feu : coche **réseaux privés** et
   autorise. (Si tu as refusé : Pare-feu Windows → « Autoriser une application » → Node.js.)
3. Ouvre `http://localhost:3000`, choisis ton pseudo, crée ton groupe.
4. Copie le **lien d'invitation** affiché dans l'app et envoie-le : il contient déjà ton adresse réseau si tu as ouvert
   l'app via cette adresse (ex. `http://192.168.1.42:3000/join/…`). Ouvre l'app via l'adresse réseau avant de copier
   le lien, sinon il pointera sur `localhost`, qui ne marche que chez toi.

⚠️ Sur un réseau d'entreprise, le pare-feu ou l'isolation des postes peut bloquer les connexions entrantes même avec
l'autorisation Windows : si tes collègues n'arrivent pas à se connecter, c'est à voir avec l'IT.

En HTTP sur le réseau local, les navigateurs n'autorisent pas la lecture du presse-papiers : le bouton « Coller » est
masqué chez les collègues, ils collent avec **Ctrl+V** (la copie du lien d'invitation fonctionne).

## Version en ligne (Vercel + Neon)

L'app tourne aussi sur **https://le-kube-gaming.vercel.app**, sans PC allumé :

- **Vercel** sert `public/` par son CDN et une fonction (`api/index.js` → `dist/vercel.js`) répond à `/api/*` et
  `/health` avec la même app Fastify (`buildApp(…, { serveStatic: false })`). Réglages dans `vercel.json`.
- **Neon** (Postgres, Francfort) remplace le fichier JSON dès que `DATABASE_URL` est définie : `PgStore`
  (`src/repositories/pg-store.ts`) a le même contrat que `Store` et parle à Neon en HTTP (`neon-http.ts`, sans
  dépendance). Les unicités sont garanties par la base.
- Build Vercel : `npm run build:vercel` = création des tables manquantes (`scripts/db-migrate.ts`), compilation du
  serveur (`dist/`) puis du front.
- Reprendre des données locales : `DATABASE_URL=… npm run db:import -- data/leaderboard.json` (base vide seulement ;
  identifiants conservés).

## Vérifier

```bash
npm run verify    # format:check + lint (tsc) + build + tests — la même commande que la CI
```

## Utilisation

1. Choisir un pseudo (pas de mot de passe), créer ou rejoindre un groupe.
2. Après chaque partie, coller le texte de partage (un ou plusieurs jeux d'un coup) → aperçu des points → **Valider**.
3. Autre appareil : menu → « Connecter un autre appareil » → ouvrir le lien (usage unique, 1 h) sur le téléphone.

### Barème (modifiable dans `src/domain/games.ts`, appliqué rétroactivement)

| Jeu           | Métrique        | Points                                                                                |
| ------------- | --------------- | ------------------------------------------------------------------------------------- |
| Extraplot     | score / 5 000   | `score / 50` → 2 491 = 50                                                             |
| Flagle        | essais sur 6    | 1/6 = 100, 2/6 = 83, … 6/6 = 17, X = 0                                                |
| Globle        | nombre d'essais | `100 − 5 × (essais − 1)` → 6 = 75, 21+ = 0                                            |
| Fermi         | écart moyen (×) | `100 × (1 − log10(écart))` → 1.28× = 89, ×2 = 70                                      |
| Roadle        | km parcourus    | `100 × km / km du trajet` → 378 / 801 = 47                                            |
| DailyGeo Pays | nombre d'essais | `100 × (9 − essais) / 8` → 2 = 88, 9+ = 0, réponse vue = 0                            |
| Bordivide     | score / 6 000   | `score / 60` → 4 170 = 70                                                             |
| Flagments     | score / 1 000   | `score / 10` → 729 = 73                                                               |
| Travle        | détours (+N)    | `100 − 15 × détours − 10 × indices` → +2 et 1 indice = 60, perdu = 0 (carte du monde) |
| Tradle        | essais sur 6    | 1/6 = 100, 2/6 = 83, … 6/6 = 17, X = 0                                                |

Le classement général additionne les points ; à points égaux dans un jeu, la métrique brute départage.

### Records

La page **Records** d'un groupe (`/g/<id>/records`) montre le meilleur résultat de chacun depuis le début, jeu par
jeu : points du jeu d'abord, métrique brute ensuite, ex aequo au même rang (le premier à l'avoir fait en tête). À la
validation, un message signale un record personnel ou du groupe battu ; une égalité ou une première partie à un jeu
n'annonce rien.

### Profil, séries, badges et face-à-face

Cliquer sur un nom ouvre son **profil** (`/g/<id>/joueur/<id>`). Tout y est recalculé depuis les scores, rien n'est stocké.

- **Série** : jours ouvrés d'affilée avec au moins une partie. Le week-end ne casse rien (y jouer ajoute un jour), la
  journée en cours non plus ; un férié ou un congé, si. Affichée au classement à partir de 3 jours.
- **Badges** (`src/domain/badges.ts`) : régularité, victoires, exploits, volume. Une victoire, une semaine ou un grand
  chelem ne compte qu'une fois la journée ou la semaine finie. « Touche-à-tout » suit la liste des jeux : en ajouter un
  le remet en jeu.
- **Face-à-face** : un point par jeu et par jour joué par les deux ; une absence n'est pas une défaite.
- **Courbe** : points par jour sur 30 jours, jusqu'à hier, avec la moyenne du groupe.

### Semaine

La page **Semaine** (`/g/<id>/semaine`) résume une semaine : podium, plus belle perf et pire raté (écart avec la moyenne
habituelle du joueur au jeu, 3 parties avant au minimum), remontada, records battus et badges gagnés, avec un texte à
copier. Une carte l'annonce sur le classement jusqu'à ce qu'elle soit ouverte ou fermée.

## Données

- Tout est dans `data/leaderboard.json` (lisible, indenté). **Sauvegarder = copier ce fichier.**
- Le fichier est réécrit en entier à chaque enregistrement, de façon atomique (fichier temporaire puis renommage) :
  une coupure ne laisse jamais un fichier à moitié écrit.
- Si le fichier est corrompu, l'app refuse de démarrer **sans le modifier** et indique le problème.
- Ne pas modifier le fichier pendant que l'app tourne : elle garde les données en mémoire et écraserait la modification.

## Structure

| Dossier / fichier           | Rôle                                                                  |
| --------------------------- | --------------------------------------------------------------------- |
| `src/server.ts`             | Démarrage : config → données → app → écoute, affiche les URL à donner |
| `src/build-app.ts`          | Fastify : routes, en-têtes de sécurité, gestion d'erreurs unique      |
| `src/config.ts`             | Variables d'environnement validées (Zod) au démarrage                 |
| `src/domain/`               | Métier pur : parseurs + barème (`games.ts`), dates, classement        |
| `src/services/`             | Cas d'usage : sessions, groupes/invitations, scores                   |
| `src/repositories/store.ts` | Seul accès aux données (fichier JSON)                                 |
| `src/routes/`               | Endpoints HTTP minces + validation des entrées                        |
| `web/src/`                  | Front TypeScript sans framework (compilé dans `public/js/`)           |
| `public/`                   | `index.html`, `styles.css`, icône                                     |
| `tests/`                    | Tests `node:test` : parseurs, classement, données, parcours API       |

## Hypothèses à connaître

- **Flagle, Fermi et Roadle** ne donnent qu'un numéro de puzzle : la date est déduite d'un ancrage (`#1716`,
  `No. 122` et `n°11` = 2026-11-25) dans `PUZZLE_ANCHORS` (`src/domain/games.ts`). Si un jour les
  dates semblent décalées, corriger l'ancrage. Travle et Tradle aussi (ancrages relevés dans le code
  de chaque jeu en décembre 2026).
- **Formats supposés** : les textes de Travle et Tradle viennent du code des jeux, pas encore de partages réels du
  groupe ; celui de Flagments vient d'un partage réel gagné, la partie perdue reste à voir. Si l'un d'eux est refusé,
  ajouter le texte collé aux tests et ajuster le parseur.
- **Jeux retirés** (`RETIRED_GAMES` dans `src/domain/games.ts` : Wonderhop, TimeGuessr) : leurs scores sont supprimés
  du fichier JSON à la migration ; en ligne, ils restent en base mais ne sont plus lus ni comptés.
- Travle : seule la carte du monde (`#travle #N`) compte ; les autres cartes (`#travle_usa`…) sont ignorées.
- Un résultat est accepté jusqu'à **7 jours** après le puzzle, et refusé s'il est daté du futur (au-delà de J+1).
- « Aujourd'hui » et le découpage semaine (lundi → dimanche) / mois suivent `APP_TIMEZONE` (Europe/Paris par défaut).
- **Roadle** : seule l'édition France est acceptée (lien `roadle.app/` sans nom de pays ; sans lien, arrivée à Paris, Lyon ou
  Marseille), les autres pays ont leur propre numérotation. Les routes rejouées (« rejouée ») sont refusées, comme dans le jeu (hors classement).
- **DailyGeo Pays** : la date vient du lien (`?s=countries-AAAAMMJJ-…`), qui doit donc être collé avec le texte. Le
  barème reprend celui de la ligue DailyGeo (8 pts au 1er essai, −1 par essai) ramené sur 100. Le mode Capitales n'est
  pas pris en compte.
- Les pseudos sont uniques (insensible à la casse).

## Pas encore fait (volontairement)

- **HTTPS** : l'app est en HTTP sur le réseau local (suffisant entre collègues, pas fait pour Internet).
- **Récupération de compte** : sans appareil connecté ni lien de connexion, un pseudo perdu ne se récupère pas.
- Limitation de débit (anti-abus), quitter un groupe / exclure un membre, renommer un pseudo.
- Lancement automatique au démarrage du PC.
