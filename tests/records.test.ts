import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { brokenRecords, computeRecords, type RecordEntry } from '../src/domain/records.ts';

const members = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Chloé' },
  { id: 4, name: 'Dan' },
];

const flagle = (userId: number, value: number, puzzleDate: string, time = '09:00'): RecordEntry => ({
  userId,
  game: 'flagle',
  puzzleDate,
  value,
  display: `${value}/6`,
  details: { maxGuesses: 6 },
  submittedAt: `${puzzleDate}T${time}:00.000Z`,
});

describe('computeRecords', () => {
  it('une ligne par joueur : son meilleur résultat, à la date où il l’a fait la première fois', () => {
    const { flagle: rows, globle } = computeRecords(members, [
      flagle(1, 4, '2026-11-20'),
      flagle(1, 2, '2026-11-25'),
      flagle(1, 2, '2026-11-22'),
      flagle(2, 3, '2026-11-25'),
    ]);
    assert.deepEqual(rows, [
      { rank: 1, player: members[0], display: '2/6', points: 83, date: '2026-11-22' },
      { rank: 2, player: members[1], display: '3/6', points: 67, date: '2026-11-25' },
    ]);
    assert.deepEqual(globle, []);
  });

  it('ex aequo au même rang, le premier à l’avoir fait en tête, le rang suivant saute', () => {
    const { flagle: rows } = computeRecords(members, [
      flagle(1, 1, '2026-11-25', '10:00'),
      flagle(2, 1, '2026-11-25', '08:00'),
      flagle(3, 1, '2026-11-24', '20:00'),
      flagle(4, 5, '2026-11-20'),
    ]);
    assert.deepEqual(
      rows.map((r) => [r.player.name, r.rank]),
      [
        ['Chloé', 1],
        ['Bob', 1],
        ['Alice', 1],
        ['Dan', 4],
      ],
    );
  });

  it('classe aux points du jeu avant la métrique brute (indices de Travle)', () => {
    const travle = (userId: number, value: number, hints: number): RecordEntry => ({
      ...flagle(userId, value, '2026-11-25'),
      game: 'travle',
      display: `+${value}`,
      details: { hints },
    });
    const { travle: rows } = computeRecords(members, [travle(1, 0, 2), travle(2, 1, 0)]);
    assert.deepEqual(
      rows.map((r) => [r.player.name, r.points]),
      [
        ['Bob', 85],
        ['Alice', 80],
      ],
    );
  });
});

describe('brokenRecords', () => {
  const before = [flagle(1, 3, '2026-11-20'), flagle(2, 2, '2026-11-20')];

  it('distingue le record du groupe du record personnel', () => {
    assert.deepEqual(brokenRecords(1, before, [flagle(1, 1, '2026-11-25')]), [{ game: 'flagle', scope: 'group' }]);
    assert.deepEqual(brokenRecords(1, before, [flagle(1, 2, '2026-11-25')]), [{ game: 'flagle', scope: 'personal' }]);
  });

  it('n’annonce ni une égalité, ni un moins bon résultat, ni une première partie', () => {
    assert.deepEqual(brokenRecords(1, before, [flagle(1, 3, '2026-11-25')]), []);
    assert.deepEqual(brokenRecords(1, before, [flagle(1, 5, '2026-11-25')]), []);
    assert.deepEqual(brokenRecords(3, before, [flagle(3, 1, '2026-11-25')]), []);
    assert.deepEqual(brokenRecords(1, [], [flagle(1, 1, '2026-11-25')]), []);
  });

  it('annonce un jeu une seule fois quand plusieurs jours sont collés', () => {
    const created = [flagle(1, 2, '2026-11-24'), flagle(1, 1, '2026-11-25')];
    assert.deepEqual(brokenRecords(1, before, created), [{ game: 'flagle', scope: 'group' }]);
  });
});
