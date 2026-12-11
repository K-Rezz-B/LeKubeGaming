import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeStandings, type ScoreEntry } from '../src/domain/leaderboard.ts';
import { periodRange, shiftPeriod } from '../src/domain/dates.ts';

const members = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Chloé' },
  { id: 4, name: 'Dan' },
];

const flagle = (userId: number, value: number, puzzleDate = '2026-11-25'): ScoreEntry => ({
  userId,
  game: 'flagle',
  puzzleDate,
  value,
  display: `${value}/6`,
  details: { maxGuesses: 6 },
});

describe('computeStandings', () => {
  it('ex aequo = même rang, le suivant saute ; les absents ne sont pas classés', () => {
    const { overall } = computeStandings(members, [flagle(1, 2), flagle(2, 2), flagle(3, 4)]);
    assert.deepEqual(
      overall.map((r) => [r.player.name, r.total, r.rank]),
      [
        ['Alice', 83, 1],
        ['Bob', 83, 1],
        ['Chloé', 50, 3],
        ['Dan', 0, null],
      ],
    );
  });

  it('cumule les points sur une période et garde le meilleur résultat par jeu', () => {
    const { overall, perGame } = computeStandings(members, [
      flagle(1, 3, '2026-11-24'),
      flagle(1, 1, '2026-11-25'),
      flagle(2, 2, '2026-11-25'),
    ]);
    assert.equal(overall[0]?.player.name, 'Alice');
    assert.equal(overall[0]?.total, 167);
    assert.equal(overall[0]?.played, 2);
    assert.equal(overall[0]?.byGame.flagle?.display, null);
    assert.deepEqual(perGame.flagle[0], {
      rank: 1,
      player: members[0],
      points: 167,
      count: 2,
      average: 84,
      best: '1/6',
    });
  });

  it('départage deux résultats aux mêmes points par la métrique brute', () => {
    const fermi = (userId: number, value: number): ScoreEntry => ({
      userId,
      game: 'fermi',
      puzzleDate: '2026-11-25',
      value,
      display: `${value}×`,
      details: {},
    });
    const { perGame } = computeStandings(members, [fermi(1, 1.281), fermi(2, 1.279)]);
    assert.deepEqual(
      perGame.fermi.map((r) => [r.player.name, r.points, r.rank]),
      [
        ['Bob', 89, 1],
        ['Alice', 89, 2],
      ],
    );
  });
});

describe('périodes', () => {
  it('semaine du lundi au dimanche, mois calendaire', () => {
    assert.deepEqual(periodRange('week', '2026-11-25'), { start: '2026-11-23', end: '2026-11-29' });
    assert.deepEqual(periodRange('week', '2026-11-29'), { start: '2026-11-23', end: '2026-11-29' });
    assert.deepEqual(periodRange('month', '2026-02-10'), { start: '2026-02-01', end: '2026-02-28' });
    assert.equal(shiftPeriod('month', '2026-01-31', 1), '2026-02-01');
    assert.equal(shiftPeriod('all', '2026-01-31', 1), null);
  });
});
