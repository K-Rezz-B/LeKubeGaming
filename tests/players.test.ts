import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeBadges, newBadges } from '../src/domain/badges.ts';
import { computeDuel } from '../src/domain/duels.ts';
import type { GameId } from '../src/domain/games.ts';
import { computeProfile } from '../src/domain/profile.ts';
import { computeRecap } from '../src/domain/recap.ts';
import type { RecordEntry } from '../src/domain/records.ts';
import { computeStreak } from '../src/domain/streaks.ts';

const alice = { id: 1, name: 'Alice' };
const bob = { id: 2, name: 'Bob' };
const members = [alice, bob];

/** Flagle, Tradle : essais sur 6. Globle : 1 essai = 100 pts, 5 de moins par essai. */
const play = (userId: number, value: number, puzzleDate: string, game: GameId = 'flagle'): RecordEntry => ({
  userId,
  game,
  puzzleDate,
  value,
  display: game === 'globle' ? `${value} essais` : `${value}/6`,
  details: game === 'globle' ? {} : { maxGuesses: 6 },
  submittedAt: `${puzzleDate}T09:00:00.000Z`,
});

// Novembre 2026 : lundi 16, mardi 17, mercredi 18, jeudi 19, vendredi 20, samedi 21, dimanche 22, lundi 23.
describe('computeStreak', () => {
  it('passe le week-end sans se casser, et y jouer ajoute un jour', () => {
    assert.deepEqual(computeStreak(['2026-11-19', '2026-11-20', '2026-11-23'], '2026-11-23'), { current: 3, best: 3 });
    assert.equal(computeStreak(['2026-11-20', '2026-11-21', '2026-11-23'], '2026-11-23').current, 3);
  });

  it('ne casse pas tant que la journée n’est pas finie, casse au jour ouvré manqué', () => {
    const dates = ['2026-11-17', '2026-11-18'];
    assert.equal(computeStreak(dates, '2026-11-19').current, 2);
    assert.deepEqual(computeStreak(dates, '2026-11-20'), { current: 0, best: 2 });
    assert.equal(computeStreak(['2026-11-20'], '2026-11-23').current, 1);
  });

  it('un jour manqué puis rattrapé répare la série ; plusieurs jeux le même jour comptent une fois', () => {
    assert.equal(computeStreak(['2026-11-16', '2026-11-18'], '2026-11-18').current, 1);
    assert.equal(computeStreak(['2026-11-18', '2026-11-16', '2026-11-17', '2026-11-17'], '2026-11-18').current, 3);
    assert.deepEqual(computeStreak([], '2026-11-18'), { current: 0, best: 0 });
  });
});

describe('computeBadges', () => {
  const badgesOf = (userId: number, scores: RecordEntry[], today: string): Record<string, string> =>
    Object.fromEntries(computeBadges(scores, today).get(userId) ?? []);

  it('une journée ne se gagne qu’une fois finie, et à deux joueurs au moins', () => {
    const day = [play(1, 2, '2026-11-17'), play(2, 3, '2026-11-17')];
    assert.equal(badgesOf(1, day, '2026-11-17')['day-1'], undefined);
    assert.equal(badgesOf(1, day, '2026-11-18')['day-1'], '2026-11-17');
    assert.equal(badgesOf(2, day, '2026-11-18')['day-1'], undefined);
    assert.equal(badgesOf(1, [play(1, 2, '2026-11-17')], '2026-11-18')['day-1'], undefined);
  });

  it('trois victoires d’affilée, une défaite remet à zéro, un ex aequo compte', () => {
    const win = (d: string): RecordEntry[] => [play(1, 2, d), play(2, 3, d)];
    const tie = (d: string): RecordEntry[] => [play(1, 3, d), play(2, 3, d)];
    const loss = (d: string): RecordEntry[] => [play(1, 4, d), play(2, 3, d)];
    const three = [...win('2026-11-17'), ...tie('2026-11-18'), ...win('2026-11-19')];
    assert.equal(badgesOf(1, three, '2026-11-20')['day-3'], '2026-11-19');
    const broken = [...win('2026-11-17'), ...loss('2026-11-18'), ...win('2026-11-19'), ...win('2026-11-20')];
    assert.equal(badgesOf(1, broken, '2026-11-21')['day-3'], undefined);
  });

  it('semaine gagnée le dimanche soir', () => {
    const week = [play(1, 2, '2026-11-17'), play(2, 3, '2026-11-17')];
    assert.equal(badgesOf(1, week, '2026-11-22')['week-1'], undefined);
    assert.equal(badgesOf(1, week, '2026-11-23')['week-1'], '2026-11-22');
  });

  it('grand chelem : premier à chaque jeu disputé, trois au moins', () => {
    const d = '2026-11-17';
    const two = [play(1, 2, d), play(2, 3, d), play(1, 2, d, 'tradle'), play(2, 3, d, 'tradle')];
    assert.equal(badgesOf(1, two, '2026-11-18').slam, undefined);
    const three = [...two, play(1, 4, d, 'globle'), play(2, 6, d, 'globle')];
    assert.equal(badgesOf(1, three, '2026-11-18').slam, d);
    const lostOne = [...two, play(1, 6, d, 'globle'), play(2, 4, d, 'globle')];
    assert.equal(badgesOf(1, lostOne, '2026-11-18').slam, undefined);
  });

  it('les nouveaux badges sont ceux que les résultats viennent d’apporter', () => {
    const before = ['16', '17', '18', '19'].map((d) => play(1, 3, `2026-11-${d}`));
    assert.deepEqual(newBadges(1, before, [play(1, 3, '2026-11-20')], '2026-11-20'), ['streak-5']);
    assert.deepEqual(newBadges(1, before, [play(1, 1, '2026-11-20')], '2026-11-20').sort(), [
      'flagle-1',
      'hundred',
      'streak-5',
    ]);
    assert.deepEqual(newBadges(1, [play(1, 1, '2026-11-19')], [play(1, 1, '2026-11-20')], '2026-11-20'), []);
  });
});

describe('computeDuel', () => {
  it('un point par jeu joué le même jour par les deux, une absence ne compte pas', () => {
    const duel = computeDuel(1, bob, [
      play(1, 2, '2026-11-17'),
      play(2, 3, '2026-11-17'),
      play(1, 3, '2026-11-18'),
      play(2, 3, '2026-11-18'),
      play(1, 1, '2026-11-19'),
      play(1, 8, '2026-11-17', 'globle'),
      play(2, 4, '2026-11-17', 'globle'),
    ]);
    assert.deepEqual([duel.wins, duel.losses, duel.ties], [1, 1, 1]);
    assert.deepEqual(duel.perGame, {
      flagle: { wins: 1, losses: 0, ties: 1 },
      globle: { wins: 0, losses: 1, ties: 0 },
    });
  });
});

describe('computeProfile', () => {
  const scores = [
    play(1, 2, '2026-11-16'),
    play(2, 3, '2026-11-16'),
    play(2, 3, '2026-11-17'),
    play(1, 2, '2026-11-18'),
    play(2, 1, '2026-11-18'),
    play(1, 2, '2026-11-19'),
  ];

  it('courbe des journées finies, avec la moyenne du groupe et un trou les jours manqués', () => {
    const { curve } = computeProfile(alice, members, scores, '2026-11-19');
    assert.deepEqual(curve, [
      { date: '2026-11-16', points: 83, average: 75 },
      { date: '2026-11-17', points: null, average: 67 },
      { date: '2026-11-18', points: 83, average: 92 },
    ]);
  });

  it('calendrier de 20 jours : gagné, joué, manqué, sans les week-ends', () => {
    const { calendar, daysWon } = computeProfile(alice, members, scores, '2026-11-19');
    assert.equal(calendar.length, 20);
    assert.deepEqual(
      calendar.slice(-5).map((d) => d.state),
      ['missed', 'won', 'missed', 'played', 'played'],
    );
    assert.equal(daysWon, 1);
  });

  it('points forts seulement à partir de trois parties, comparés aux autres', () => {
    assert.deepEqual(computeProfile(alice, members, scores, '2026-11-19').strengths, ['flagle']);
    assert.deepEqual(computeProfile(alice, members, scores.slice(0, 5), '2026-11-19').strengths, []);
    assert.deepEqual(computeProfile(bob, members, scores, '2026-11-19').weaknesses, ['flagle']);
  });

  it('avancement des badges à gagner, date des badges gagnés', () => {
    const { badges } = computeProfile(alice, members, scores, '2026-11-19');
    const find = (id: string) => badges.find((b) => b.id === id);
    assert.deepEqual(find('streak-5')?.progress, { value: 2, target: 5 });
    assert.deepEqual(find('games-100')?.progress, { value: 3, target: 100 });
    assert.equal(find('day-1')?.date, '2026-11-16');
    assert.equal(find('day-1')?.progress, null);
  });

  it('un joueur sans aucune partie a une fiche vide', () => {
    const p = computeProfile({ id: 9, name: 'Zoé' }, [...members, { id: 9, name: 'Zoé' }], scores, '2026-11-19');
    assert.equal(p.average, null);
    assert.deepEqual(p.games, {});
    assert.deepEqual(p.streak, { current: 0, best: 0 });
  });
});

describe('computeRecap', () => {
  const past = [
    play(1, 4, '2026-11-16'),
    play(1, 4, '2026-11-17'),
    play(1, 4, '2026-11-18'),
    play(2, 2, '2026-11-16'),
    play(2, 2, '2026-11-17'),
    play(2, 2, '2026-11-18'),
  ];
  const week = [play(1, 1, '2026-11-23'), play(1, 2, '2026-11-24'), play(1, 2, '2026-11-25'), play(2, 6, '2026-11-23')];

  it('plus belle perf et pire raté par rapport à la moyenne d’avant, remontée, records et badges', () => {
    const r = computeRecap(members, [...past, ...week], '2026-11-25', '2026-11-30');
    assert.deepEqual([r.start, r.end, r.inProgress], ['2026-11-23', '2026-11-29', false]);
    assert.deepEqual(
      r.standings.map((s) => [s.player.name, s.total]),
      [
        ['Alice', 266],
        ['Bob', 17],
      ],
    );
    assert.deepEqual([r.best?.player.name, r.best?.points, r.best?.average], ['Alice', 100, 50]);
    assert.deepEqual([r.worst?.player.name, r.worst?.points, r.worst?.average], ['Bob', 17, 83]);
    assert.deepEqual(r.comeback, { player: alice, gain: 116, total: 266 });
    assert.deepEqual(r.records, [{ player: alice, game: 'flagle', scope: 'group', display: '1/6' }]);
    assert.ok(r.badges.some((b) => b.player.id === 1 && b.id === 'week-1'));
  });

  it('semaine en cours : pas de remontée ; trop peu de recul : ni perf ni raté', () => {
    const running = computeRecap(members, [...past, ...week], '2026-11-25', '2026-11-25');
    assert.equal(running.inProgress, true);
    assert.equal(running.comeback, null);
    const young = computeRecap(members, [...past.slice(1, 3), ...week.slice(0, 1)], '2026-11-25', '2026-11-30');
    assert.equal(young.best, null);
    assert.equal(young.worst, null);
  });

  it('deux joueurs battent le record du groupe : seul le meilleur le garde', () => {
    const both = [play(1, 1, '2026-11-23'), play(2, 2, '2026-11-23')];
    const before = [play(1, 4, '2026-11-16'), play(2, 4, '2026-11-16')];
    const r = computeRecap(members, [...before, ...both], '2026-11-23', '2026-11-30');
    assert.deepEqual(
      r.records.map((x) => [x.player.name, x.scope]),
      [
        ['Alice', 'group'],
        ['Bob', 'personal'],
      ],
    );
  });
});
