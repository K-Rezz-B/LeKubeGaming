# Le Kube Gaming · Leaderboard

Leaderboard multi-jeux (Extraplot, Flagle, Globle, Fermi, Roadle, DailyGeo Pays, Bordivide) : parse les textes de partage, points 0-100 par jeu,
classements par groupe, invitations par lien. Node 24 (TypeScript exécuté nativement) + Fastify + Zod,
données dans un fichier JSON (réseau local) ou dans Postgres Neon (version en ligne sur Vercel, `DATABASE_URL`), front TypeScript sans framework. Voir `README.md`.

## 🧼 Qualité de code — non négociable

### Les 4 règles qui priment sur tout

1. **Le comportement ne change pas.** Refactoring, correction de bug et feature ne se mélangent jamais dans la même passe.
   Un bug croisé se **signale** (fichier:ligne + scénario), il ne se corrige pas en passant.
2. **Les conventions de ce dépôt gagnent** sur toute préférence générale. On lit le code voisin avant d'écrire. Aucune
   migration de bibliothèque, framework, ORM ou logger sans décision explicite.
3. **Rien n'est « propre » sans preuve.** Build + lint + tests verts, sortie affichée. Jamais de « c'est corrigé » sans
   exécution.
4. **Correctness et sécurité avant l'esthétique.** Une erreur avalée ou un secret dans un log passe avant un `any` ou un
   fichier trop long.

### ✅ Avant de committer — obligatoire

```bash
npm run format    # prettier -w .
npm run lint      # tsc (serveur + tests) puis tsc (front), sans émission
npm run build     # compile web/src → public/js
npm test          # node --test tests/*.test.ts
# ou tout d'un coup, comme la CI : npm run verify
```

Aucun commit ni MR si l'une échoue. On corrige la cause — **on ne désactive pas le test, on ne fait pas taire le
linter**. En cas d'échec, on le dit avec la sortie brute.

### ⛔ Interdits absolus

- Supprimer, `skip` ou affaiblir un test pour obtenir du vert. `--no-verify` interdit.
- Faire taire un outil au lieu de régler le fond : `any`, `@ts-ignore`, `catch {}`. Une exception justifiée est
  **commentée avec sa raison**.
- Loguer un secret, un jeton de session, un lien de connexion, un code d'invitation, un cookie ou une PII.
- Toucher aux lockfiles à la main, ou changer le format du fichier de données (`DataSchema` dans `store.ts`) sans
  incrémenter `FILE_VERSION` et écrire la migration : un fichier existant au mauvais format bloque le démarrage.
- Ajouter une dépendance, changer une route, un DTO, une variable d'env ou le format des données sans validation.
- Utiliser `innerHTML` dans le front : tout passe par `h()` (`web/src/dom.ts`) pour éviter l'injection de HTML.
- Reformater des fichiers hors périmètre : un diff doit rester relisible.

### 🧱 Structure attendue

- **Couches :** `src/routes` (HTTP + validation Zod) → `src/services` (cas d'usage) → `src/repositories/store.ts`
  (données). `src/domain` est pur (aucune I/O, aucun framework) et testé unitairement.
- **Tout accès aux données** vit dans `src/repositories/` : `store.ts` (fichier JSON) et `pg-store.ts` (Postgres), même
  contrat `Repository`. Toute nouvelle méthode s'ajoute aux DEUX (et au type `Repository`).
- **DTO de sortie** dans `src/routes/context.ts` ; types côté front dans `web/src/api.ts` (à tenir alignés).
- **Ajouter un jeu / changer un barème** : uniquement `src/domain/games.ts` (+ fixture et test dans `tests/`). Les points
  sont recalculés à la lecture, donc rétroactifs.
- Imports serveur avec l'extension `.ts` (exécution native Node) ; imports front avec `.js` (sortie de `tsc`). Syntaxe
  TypeScript « effaçable » uniquement (`erasableSyntaxOnly` : pas d'`enum`, pas de propriétés de paramètre).

### 📡 Logs

- Logger Pino de Fastify (`request.log` / `app.log`), JSON sur stdout. Pas de `console.log`.
- Message stable, valeurs dans les champs (`request.log.info({ userId }, 'groupe créé')`).
- Les URL contenant un jeton (`/login/…`, `/join/…`, `/api/invites/…`) sont masquées par `redactUrl` (`src/build-app.ts`).

### ⚙️ Configuration

Toute valeur d'environnement vient de `src/config.ts` (schéma Zod, validé au démarrage, fail-fast). Un défaut doit être
**inerte**. Exception assumée : `HOST=0.0.0.0` par défaut, car le but de l'app est d'être jointe par les collègues du
réseau local (`HOST=127.0.0.1` pour la restreindre au PC).

### 🧪 Pièges de ce projet

- **Dates de Flagle/Fermi/Roadle** déduites du numéro via `PUZZLE_ANCHORS` (`src/domain/games.ts`) : un ancrage faux décale
  tous les résultats de ce jeu d'un ou plusieurs jours.
- **Données en mémoire + fichier** : `Store` charge le JSON au démarrage puis réécrit tout le fichier à chaque
  mutation (temporaire + renommage, écritures en file). Toute mutation doit appeler `#persist()`, et les vérifications
  d'unicité doivent rester **synchrones** avec l'insertion (pas d'`await` entre les deux) pour éviter les doublons.
- Un seul processus doit écrire le fichier : ne jamais lancer deux serveurs sur le même `DATA_FILE`.
- En HTTP via l'IP du PC, le navigateur n'est pas un « contexte sécurisé » : pas d'API presse-papiers ni de
  `navigator.share`. Toujours prévoir un repli (`canUseClipboardApi` dans `web/src/dom.ts`).
- Le front n'est pas servi tant que `npm run build` n'a pas été lancé (`public/js/` est généré et ignoré par git).
- Tests : `Store.open(null)` = données en mémoire, sans fichier.
- Fastify refuse un `POST` JSON au corps vide : le client front envoie toujours `{}` au minimum.
- La CSP interdit les styles inline (`style-src 'self'`) : pas d'attribut `style`, utiliser des classes CSS.
