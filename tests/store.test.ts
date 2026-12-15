import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataFileError, Store, UniqueViolation } from '../src/repositories/store.ts';

const NOW = '2026-11-25T09:00:00.000Z';
const dir = mkdtempSync(join(tmpdir(), 'lkg-store-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const flagle = (userId: number, puzzleDate: string) => ({
  userId,
  game: 'flagle' as const,
  puzzleDate,
  puzzleLabel: '#1716',
  value: 2,
  display: '2/6',
  details: { maxGuesses: 6 },
  rawText: 'Flagle #1716 - 2/6',
  submittedAt: NOW,
});

describe('Store JSON', () => {
  it('démarre sans fichier, puis le crée au premier enregistrement (dossier compris)', async () => {
    const file = join(dir, 'neuf', 'data.json');
    const store = await Store.open(file);
    assert.equal(existsSync(file), false);
    await store.createUser('Alice', 'alice', NOW);
    await store.close();
    assert.equal(existsSync(file), true);
    assert.equal(existsSync(`${file}.tmp`), false);
  });

  it('retrouve toutes les données après redémarrage', async () => {
    const file = join(dir, 'persist.json');
    const a = await Store.open(file);
    const alice = await a.createUser('Alice', 'alice', NOW);
    const group = await a.createGroup('Le Kube', alice.id, 'code-123456', NOW);
    await a.insertScore(flagle(alice.id, '2026-11-25'));
    await a.close();

    const b = await Store.open(file);
    assert.deepEqual(await b.listGroupsOf(alice.id), [{ ...group }]);
    const [score] = await b.listGroupScores(group.id, '2026-11-25', '2026-11-25');
    assert.equal(score?.display, '2/6');
    // Les compteurs d'identifiants repartent après le dernier utilisé.
    const bob = await b.createUser('Bob', 'bob', NOW);
    assert.equal(bob.id, alice.id + 1);
    await b.close();
  });

  it('ne perd aucune écriture lancée en parallèle', async () => {
    const file = join(dir, 'parallel.json');
    const store = await Store.open(file);
    const users = await Promise.all(
      Array.from({ length: 20 }, (_, i) => store.createUser(`Joueur ${i}`, `joueur ${i}`, NOW)),
    );
    await store.close();
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { users: unknown[] };
    assert.equal(saved.users.length, users.length);
  });

  it('applique les contraintes d’unicité', async () => {
    const store = await Store.open(null);
    const alice = await store.createUser('Alice', 'alice', NOW);
    await assert.rejects(store.createUser('ALICE', 'alice', NOW), UniqueViolation);
    await store.insertScore(flagle(alice.id, '2026-11-25'));
    await assert.rejects(store.insertScore(flagle(alice.id, '2026-11-25')), UniqueViolation);
    await store.createGroup('A', alice.id, 'meme-code', NOW);
    await assert.rejects(store.createGroup('B', alice.id, 'meme-code', NOW), UniqueViolation);
  });

  it('refuse un fichier corrompu sans l’écraser', async () => {
    const file = join(dir, 'corrompu.json');
    writeFileSync(file, '{ pas du json', 'utf8');
    await assert.rejects(Store.open(file), DataFileError);
    writeFileSync(file, JSON.stringify({ version: 99 }), 'utf8');
    await assert.rejects(Store.open(file), /format inattendu/);
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify({ version: 99 }));
  });

  for (const [version, retired] of [
    [1, 'wonderhop'],
    [2, 'timeguessr'],
  ] as const) {
    it(`migre un fichier v${version} en retirant les scores des jeux retirés (${retired})`, async () => {
      const file = join(dir, `v${version}.json`);
      const score = (id: number, game: string) => ({ id, ...flagle(1, '2026-11-25'), game });
      const old = {
        version,
        nextIds: { user: 2, group: 1, score: 3 },
        users: [{ id: 1, name: 'Alice', nameKey: 'alice', createdAt: NOW }],
        sessions: [],
        loginLinks: [],
        groups: [],
        memberships: [],
        scores: [score(1, 'flagle'), score(2, retired)],
      };
      writeFileSync(file, JSON.stringify(old), 'utf8');
      const store = await Store.open(file);
      assert.equal(await store.hasScore(1, 'flagle', '2026-11-25'), true);
      await store.createUser('Bob', 'bob', NOW);
      await store.close();
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(saved.version, 3);
      assert.deepEqual(
        saved.scores.map((s: { game: string }) => s.game),
        ['flagle'],
      );
    });
  }
});
