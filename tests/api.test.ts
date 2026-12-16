import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp, redactUrl } from '../src/build-app.ts';
import { ConfigError, loadConfig } from '../src/config.ts';
import { Store } from '../src/repositories/store.ts';
import { SHARES } from './fixtures.ts';

// 2026-11-25 à 10 h, heure de Paris.
const NOW = new Date('2026-11-25T09:00:00Z');

function cookieOf(res: LightMyRequestResponse): string {
  const c = res.cookies.find((x) => x.name === 'lkg_session');
  assert.ok(c, 'cookie de session attendu');
  return `lkg_session=${c.value}`;
}

describe('API — parcours complet', () => {
  let app: FastifyInstance;
  let store: Store;

  before(async () => {
    store = await Store.open(null); // en mémoire, sans fichier
    const config = loadConfig({ LOG_LEVEL: 'silent' });
    app = await buildApp({ config, store, clock: () => NOW });
  });

  after(async () => {
    await app.close();
    await store.close();
  });

  const post = (url: string, payload: object, cookie?: string) =>
    app.inject({ method: 'POST', url, payload, ...(cookie ? { headers: { cookie } } : {}) });
  const get = (url: string, cookie?: string) =>
    app.inject({ method: 'GET', url, ...(cookie ? { headers: { cookie } } : {}) });

  let alice = '';
  let bob = '';
  let groupId = 0;
  let inviteCode = '';

  it('crée un joueur et pose un cookie HttpOnly', async () => {
    const res = await post('/api/session', { name: '  Alice ' });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().user.name, 'Alice');
    const setCookie = String(res.headers['set-cookie']);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    alice = cookieOf(res);
  });

  it('refuse un pseudo invalide (400) ou déjà pris, casse comprise (409)', async () => {
    assert.equal((await post('/api/session', { name: 'A' })).statusCode, 400);
    const missing = await post('/api/session', {});
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().error.message, 'Choisis un pseudo.');
    const dup = await post('/api/session', { name: 'ALICE' });
    assert.equal(dup.statusCode, 409);
    assert.match(dup.json().error.message, /déjà pris/);
  });

  it('exige une session pour /api/me (401)', async () => {
    assert.equal((await get('/api/me')).statusCode, 401);
  });

  it('crée un groupe et expose son lien d’invitation', async () => {
    const res = await post('/api/groups', { name: 'Le Kube' }, alice);
    assert.equal(res.statusCode, 201);
    const { group } = res.json();
    assert.equal(group.isOwner, true);
    assert.match(group.inviteCode, /^[A-Za-z0-9_-]{6,32}$/);
    groupId = group.id;
    inviteCode = group.inviteCode;
  });

  it('un invité voit le groupe puis le rejoint via le lien', async () => {
    const preview = await get(`/api/invites/${inviteCode}`);
    assert.equal(preview.statusCode, 200);
    assert.deepEqual(preview.json(), { group: { name: 'Le Kube', memberCount: 1 } });

    bob = cookieOf(await post('/api/session', { name: 'Bob' }));
    const join = await post(`/api/invites/${inviteCode}/join`, {}, bob);
    assert.equal(join.statusCode, 200);
    assert.equal(join.json().group.memberCount, 2);
    assert.equal(join.json().group.isOwner, false);

    assert.equal((await get('/api/invites/inconnu123')).statusCode, 404);
  });

  it('un non-membre ne voit pas le classement (404)', async () => {
    const carol = cookieOf(await post('/api/session', { name: 'Carol' }));
    assert.equal((await get(`/api/groups/${groupId}/leaderboard`, carol)).statusCode, 404);
  });

  it('renomme le joueur connecté sans toucher à ses groupes', async () => {
    const patch = (payload: object, cookie?: string) =>
      app.inject({ method: 'PATCH', url: '/api/me', payload, ...(cookie ? { headers: { cookie } } : {}) });
    const dave = cookieOf(await post('/api/session', { name: 'Dave' }));
    const daveGroup = (await post('/api/groups', { name: 'Chez Dave' }, dave)).json().group.id;

    assert.equal((await patch({ name: 'David' })).statusCode, 401);
    assert.equal((await patch({ name: 'D' }, dave)).statusCode, 400);
    const taken = await patch({ name: 'bob' }, dave);
    assert.equal(taken.statusCode, 409);
    assert.match(taken.json().error.message, /déjà pris/);

    const res = await patch({ name: ' David ' }, dave);
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.name, 'David');
    assert.equal((await patch({ name: 'DAVID' }, dave)).statusCode, 200, 'changer la casse de son propre pseudo');

    const me = (await get('/api/me', dave)).json();
    assert.equal(me.user.name, 'DAVID');
    assert.deepEqual(
      me.groups.map((g: { id: number }) => g.id),
      [daveGroup],
    );
    assert.equal((await post('/api/session', { name: 'Dave' })).statusCode, 201, 'l’ancien pseudo est libéré');
  });

  it('aperçu : reconnaît les 10 jeux collés d’un coup, sans rien écrire', async () => {
    const text = Object.values(SHARES).join('\n\n');
    const res = await post('/api/scores/preview', { text }, alice);
    assert.equal(res.statusCode, 200);
    const items = res.json().items as { game: string; points: number; error: string | null }[];
    assert.deepEqual(
      items.map((i) => [i.game, i.points, i.error]),
      [
        ['extraplot', 50, null],
        ['flagle', 83, null],
        ['globle', 75, null],
        ['fermi', 89, null],
        ['roadle', 47, null],
        ['dailygeo-pays', 88, null],
        ['bordivide', 70, null],
        ['flagments', 73, null],
        ['travle', 60, null],
        ['tradle', 67, null],
      ],
    );
    assert.equal((await get('/api/me/scores', alice)).json().scores.length, 0);
  });

  it('refuse un texte non reconnu (422) ou vide (400)', async () => {
    assert.equal((await post('/api/scores', { text: 'bonjour' }, alice)).statusCode, 422);
    assert.equal((await post('/api/scores', { text: '   ' }, alice)).statusCode, 400);
  });

  it('enregistre les scores, refuse les doublons, calcule le classement', async () => {
    const all = Object.values(SHARES).join('\n\n');
    const created = await post('/api/scores', { text: all }, alice);
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().created.length, 10);

    const again = await post('/api/scores', { text: SHARES.flagle }, alice);
    assert.equal(again.statusCode, 200);
    assert.equal(again.json().created.length, 0);
    assert.match(again.json().rejected[0].error, /Déjà enregistré/);

    const bobFlagle = await post('/api/scores', { text: 'Flagle #1716 - 1/6 🏁\n🟩🟩🟩🟩🟩' }, bob);
    assert.equal(bobFlagle.statusCode, 201);

    const board = (await get(`/api/groups/${groupId}/leaderboard?period=day`, bob)).json();
    assert.equal(board.anchor, '2026-11-25');
    assert.equal(board.next, null);
    assert.deepEqual(
      board.overall.map((r: { player: { name: string }; total: number; rank: number }) => [
        r.player.name,
        r.total,
        r.rank,
      ]),
      [
        ['Alice', 702, 1],
        ['Bob', 100, 2],
      ],
    );
    assert.deepEqual(
      board.perGame.flagle.map((r: { player: { name: string }; best: string }) => [r.player.name, r.best]),
      [
        ['Bob', '1/6'],
        ['Alice', '2/6'],
      ],
    );

    const week = (await get(`/api/groups/${groupId}/leaderboard?period=week&date=2026-11-25`, alice)).json();
    assert.equal(week.start, '2026-11-23');
    assert.equal(week.end, '2026-11-29');
    assert.equal(week.overall[0].total, 702);
  });

  it('records : meilleur résultat de chacun, réservé aux membres', async () => {
    const url = `/api/groups/${groupId}/records`;
    const { members, perGame } = (await get(url, bob)).json();
    assert.equal(members.length, 2);
    assert.deepEqual(
      perGame.flagle.map((r: { player: { name: string }; display: string; date: string; rank: number }) => [
        r.player.name,
        r.display,
        r.date,
        r.rank,
      ]),
      [
        ['Bob', '1/6', '2026-11-25', 1],
        ['Alice', '2/6', '2026-11-25', 2],
      ],
    );
    const outsider = cookieOf(await post('/api/session', { name: 'Intrus' }));
    assert.equal((await get(url, outsider)).statusCode, 404);
    assert.equal((await get(url)).statusCode, 401);
  });

  it('annonce un record battu dans le groupe ouvert ; groupe étranger refusé sans rien écrire', async () => {
    const text = 'Flagle #1715 - 1/6 🏁\n🟩🟩🟩🟩🟩';
    const outsider = cookieOf(await post('/api/session', { name: 'Intruse' }));
    assert.equal((await post('/api/scores', { text, groupId }, outsider)).statusCode, 404);
    assert.equal((await get('/api/me/scores', outsider)).json().scores.length, 0);

    // Alice avait 2/6, Bob 1/6 : elle bat son record et égale celui du groupe.
    const res = await post('/api/scores', { text, groupId }, alice);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.json().records, [{ game: 'flagle', scope: 'personal' }]);
    assert.deepEqual(
      res.json().badges.map((b: { name: string }) => b.name),
      ['Du premier coup', 'Sans faute'],
    );
  });

  it('profil et récap : réservés aux membres, série au classement', async () => {
    const { user } = (await get('/api/me', alice)).json();
    const profileUrl = `/api/groups/${groupId}/players/${user.id}`;
    const profile = (await get(profileUrl, bob)).json();
    assert.equal(profile.player.name, 'Alice');
    assert.deepEqual(profile.streak, { current: 2, best: 2 });
    assert.equal(profile.duels[0].opponent.name, 'Bob');
    assert.deepEqual((await get(`/api/groups/${groupId}/leaderboard`, bob)).json().streaks[user.id], 2);
    assert.equal((await get(`/api/groups/${groupId}/players/9999`, bob)).statusCode, 404);

    const recapUrl = `/api/groups/${groupId}/recap`;
    const recap = (await get(recapUrl, bob)).json();
    assert.deepEqual([recap.start, recap.inProgress, recap.previous, recap.next], ['2026-11-23', true, null, null]);
    assert.equal((await get(`${recapUrl}?date=2026-02-30`, bob)).statusCode, 400);

    const outsider = cookieOf(await post('/api/session', { name: 'Curieux' }));
    for (const url of [profileUrl, recapUrl]) {
      assert.equal((await get(url, outsider)).statusCode, 404);
      assert.equal((await get(url)).statusCode, 401);
    }
  });

  it('refuse un puzzle trop ancien ou futur', async () => {
    const res = await post('/api/scores/preview', { text: 'Flagle #1700 - 3/6 🏁\n\nFlagle #1730 - 3/6 🏁' }, bob);
    const [old, future] = res.json().items;
    assert.match(old.error, /trop ancien/);
    assert.match(future.error, /futur/);
  });

  it('valide les paramètres du classement (400)', async () => {
    assert.equal((await get(`/api/groups/${groupId}/leaderboard?period=year`, alice)).statusCode, 400);
    assert.equal((await get(`/api/groups/${groupId}/leaderboard?date=2026-02-30`, alice)).statusCode, 400);
    assert.equal((await get('/api/groups/abc/leaderboard', alice)).statusCode, 400);
  });

  it('seul le propriétaire régénère le lien ; l’ancien lien ne marche plus', async () => {
    assert.equal((await post(`/api/groups/${groupId}/invite`, {}, bob)).statusCode, 403);
    const res = await post(`/api/groups/${groupId}/invite`, {}, alice);
    assert.equal(res.statusCode, 200);
    assert.notEqual(res.json().group.inviteCode, inviteCode);
    assert.equal((await get(`/api/invites/${inviteCode}`)).statusCode, 404);
  });

  it('un joueur ne supprime que ses propres scores', async () => {
    const [score] = (await get('/api/me/scores', alice)).json().scores;
    assert.equal(
      (await app.inject({ method: 'DELETE', url: `/api/scores/${score.id}`, headers: { cookie: bob } })).statusCode,
      404,
    );
    assert.equal(
      (await app.inject({ method: 'DELETE', url: `/api/scores/${score.id}`, headers: { cookie: alice } })).statusCode,
      204,
    );
  });

  it('lien de connexion pour un autre appareil : usage unique', async () => {
    const link = await post('/api/me/login-links', {}, alice);
    assert.equal(link.statusCode, 201);
    const { token } = link.json();

    const login = await post('/api/login', { token });
    assert.equal(login.statusCode, 200);
    assert.equal(login.json().user.name, 'Alice');
    const me = await get('/api/me', cookieOf(login));
    assert.equal(me.json().groups[0].name, 'Le Kube');

    assert.equal((await post('/api/login', { token })).statusCode, 410);
  });

  it('déconnexion : la session est révoquée', async () => {
    assert.equal((await post('/api/logout', {}, bob)).statusCode, 204);
    assert.equal((await get('/api/me', bob)).statusCode, 401);
  });

  it('health, en-têtes de sécurité et pages de l’application', async () => {
    const res = await get('/health');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { status: 'ok' });
    assert.match(String(res.headers['content-security-policy']), /default-src 'self'/);
    assert.equal(res.headers['referrer-policy'], 'no-referrer');

    for (const page of ['records', 'semaine', 'joueur/1']) {
      assert.equal((await get(`/g/${groupId}/${page}`)).statusCode, 200);
    }
    const page = await get(`/join/${inviteCode}`);
    assert.equal(page.statusCode, 200);
    assert.match(page.headers['content-type'] ?? '', /text\/html/);
    assert.equal((await get('/api/nope')).statusCode, 404);
  });
});

describe('configuration et journalisation', () => {
  it('refuse une configuration invalide au démarrage', () => {
    assert.throws(() => loadConfig({ PORT: 'abc' }), ConfigError);
    assert.throws(() => loadConfig({ APP_TIMEZONE: 'Mars/Olympus' }), /fuseau horaire/);
    assert.throws(() => loadConfig({ TRUST_PROXY: 'peut-être' }), ConfigError);
  });

  it('par défaut : ouvert au réseau local, fichier JSON, pas de proxy', () => {
    const c = loadConfig({});
    assert.equal(c.HOST, '0.0.0.0');
    assert.equal(c.DATA_FILE, './data/leaderboard.json');
    assert.equal(c.TRUST_PROXY, false);
  });

  it('masque les jetons dans les URL journalisées', () => {
    assert.equal(redactUrl('/login/abcDEF123_-xyz?x=1'), '/login/[masqué]?x=1');
    assert.equal(redactUrl('/api/invites/Zx9k2LmQp/join'), '/api/invites/[masqué]/join');
    assert.equal(redactUrl('/api/me'), '/api/me');
  });
});
