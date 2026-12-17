import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, splitShares } from '../src/domain/games.ts';
import { ShareParseError } from '../src/domain/errors.ts';
import { SHARES } from './fixtures.ts';

describe('parseurs des textes de partage', () => {
  it('Extraplot : score, date, défi', () => {
    const r = GAMES.extraplot.parse(SHARES.extraplot);
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 2491);
    assert.equal(r.details.max, 5000);
    assert.equal(r.details.challengeUrl, 'https://guessdash.com/extraplot?c=dctdbl');
    assert.equal(GAMES.extraplot.points(r.value, r.details), 50);
  });

  it('Flagle : numéro → date, essais', () => {
    const r = GAMES.flagle.parse(SHARES.flagle);
    assert.equal(r.puzzleLabel, '#1716');
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 2);
    assert.equal(r.display, '2/6');
    assert.equal(GAMES.flagle.points(r.value, r.details), 83);
  });

  it('Flagle : échec X/6 = 0 point, puzzle de la veille', () => {
    const r = GAMES.flagle.parse('Flagle #1715 - X/6 🏁\n\n⬛⬛⬛⬛⬛');
    assert.equal(r.puzzleDate, '2026-11-24');
    assert.equal(r.display, 'X/6');
    assert.equal(GAMES.flagle.points(r.value, r.details), 0);
  });

  it('Globle : date, essais, série', () => {
    const r = GAMES.globle.parse(SHARES.globle);
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 6);
    assert.equal(r.details.streak, 3);
    assert.equal(r.details.averageGuesses, 8.94);
    assert.equal(GAMES.globle.points(r.value, r.details), 75);
  });

  it('Fermi : ratio, top %, manches', () => {
    const r = GAMES.fermi.parse(SHARES.fermi);
    assert.equal(r.puzzleLabel, 'No. 122');
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 1.28);
    assert.equal(r.details.topPercent, 2);
    assert.equal(r.details.rounds, '1.04× · 1.83× · 1.11×');
    assert.equal(GAMES.fermi.points(r.value, r.details), 89);
  });

  it('Roadle : numéro → date, part du trajet parcourue', () => {
    const r = GAMES.roadle.parse(SHARES.roadle);
    assert.equal(r.puzzleLabel, 'n°11');
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.display, '378 / 801 km');
    assert.equal(r.details.route, 'Brest → Paris');
    assert.equal(r.details.grid, '🟧⬛⬛🟥🟩🟥🟩');
    assert.equal(GAMES.roadle.points(r.value, r.details), 47);
  });

  it('Roadle : arrivée = 100 points, puzzle de la veille', () => {
    const r = GAMES.roadle.parse('Roadle n°10 · Calais → Paris\n🚗 290 / 290 km, arrivée à Paris !\n🟦🟦🟦🟦🟦🟦🟦');
    assert.equal(r.puzzleDate, '2026-11-24');
    assert.equal(GAMES.roadle.points(r.value, r.details), 100);
  });

  it('Roadle : accepte les autres arrivées de l’édition France (partage réel du 2026-12-17)', () => {
    const text =
      'Roadle n°33 · Pau → Marseille\n🚗 225 / 655 km, à 430 km de Marseille, après Foix\n⬜🟧🟧🟥🟥⬛🟥\nhttps://roadle.app/?s=share#f=abcd1234';
    const r = GAMES.roadle.parse(text);
    assert.equal(r.puzzleDate, '2026-12-17');
    assert.equal(r.display, '225 / 655 km');
    assert.equal(r.details.route, 'Pau → Marseille');
    assert.equal(r.details.grid, '⬜🟧🟧🟥🟥⬛🟥');
    assert.equal(GAMES.roadle.points(r.value, r.details), 34);
    // Sans le lien, l'arrivée suffit.
    assert.equal(GAMES.roadle.parse('Roadle n°33 · Lille → Lyon\n🚗 10 / 690 km').details.route, 'Lille → Lyon');
  });

  it('Roadle : refuse une partie rejouée et une autre édition que la France', () => {
    assert.throws(
      () => GAMES.roadle.parse('Roadle n°9 (rejouée) · Lille → Paris\n🚗 100 / 220 km, à 120 km de Paris'),
      /Partie rejouée/,
    );
    assert.throws(() => GAMES.roadle.parse('Roadle n°3 · Milano → Roma\n🚗 300 / 570 km'), /édition France/);
    assert.throws(
      () => GAMES.roadle.parse('Roadle n°3 · Milano → Roma\n🚗 300 / 570 km\nhttps://roadle.app/italy/?s=share'),
      /édition France/,
    );
  });

  it('DailyGeo Pays : essais en chiffres gras, date tirée du lien, top %', () => {
    const r = GAMES['dailygeo-pays'].parse(SHARES['dailygeo-pays']);
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 2);
    assert.equal(r.display, '2 essais');
    assert.equal(r.details.topPercent, 13);
    assert.equal(r.details.grid, '🟥🟩🟧🟥🟧🟥🟥\n🟩🟩🟩🟩🟩🟩🟩');
    assert.equal(GAMES['dailygeo-pays'].points(r.value, r.details), 88);
  });

  it('DailyGeo Pays : réponse vue = 0 point, lien obligatoire, mode Capitales ignoré', () => {
    const r = GAMES['dailygeo-pays'].parse(
      '🌍 DailyGeo Pays - réponse révélée après 12 essais\n🟥🟥🟥🟥🟥🟥🟥\nhttps://dailygeo.live/fr/mode/countries?s=countries-20261124-r',
    );
    assert.equal(r.puzzleDate, '2026-11-24');
    assert.equal(r.display, 'réponse vue (12 essais)');
    assert.equal(GAMES['dailygeo-pays'].points(r.value, r.details), 0);
    assert.throws(() => GAMES['dailygeo-pays'].parse('DailyGeo Pays - 𝟑 essais ⭐'), /Lien/);
    assert.deepEqual(splitShares('🌍 DailyGeo Capitales - 𝟑 essais ⭐\n?s=capitals-20261125-3'), []);
  });

  it('Bordivide : date, score / 6 000, pourcentage battu, défi', () => {
    const r = GAMES.bordivide.parse(SHARES.bordivide);
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 4170);
    assert.equal(r.details.max, 6000);
    assert.equal(r.details.beatPercent, 97);
    assert.equal(r.details.grid, '🟩🟩🟨🟧🟩🟩');
    assert.equal(r.details.challengeUrl, 'https://guessdash.com/bordivide?c=mc9ap9');
    assert.equal(GAMES.bordivide.points(r.value, r.details), 70);
  });

  it('Flagments : date, score en points, ouvertures, erreurs, grille, défi', () => {
    const r = GAMES.flagments.parse(SHARES.flagments);
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 729);
    assert.equal(r.display, '729 / 1\u202f000');
    assert.equal(r.details.peeks, 4);
    assert.equal(r.details.misses, 0);
    assert.equal(r.details.grid, '⬛⬛⬛⬛⬛⬛\n⬛🟣🟣🟣🟣⬛\n⬛⬛⬛⬛⬛⬛\n⬛⬛⬛⬛⬛⬛');
    assert.equal(r.details.challengeUrl, 'https://guessdash.com/flagments?c=yk11b1');
    assert.equal(GAMES.flagments.points(r.value, r.details), 73);
  });

  it('Flagments : « Also today: Bordivide » n’est pas pris pour un partage Bordivide', () => {
    assert.deepEqual(
      splitShares(SHARES.flagments).map((b) => b.game),
      ['flagments'],
    );
  });

  it('Flagments : score parfait, zéro, erreurs, score incohérent ou absent', () => {
    const parse = (rest: string) => GAMES.flagments.parse(`Flagments · Nov 24, 2026\n${rest}`);
    const perfect = parse('Found it with 1 peek\n1,000 pts · no misses');
    assert.equal(perfect.puzzleDate, '2026-11-24');
    assert.equal(GAMES.flagments.points(perfect.value, perfect.details), 100);
    assert.equal(parse('648 pts · 1 miss').details.misses, 1);
    const zero = parse('0 pts · 5 misses');
    assert.equal(zero.details.misses, 5);
    assert.equal(GAMES.flagments.points(zero.value, zero.details), 0);
    assert.throws(() => parse('1,200 pts'), /incohérent/);
    assert.throws(() => parse('Also today: Bordivide 2,306'), /introuvable/);
  });

  it('TimeGuessr, retiré, n’est plus reconnu', () => {
    assert.deepEqual(splitShares('TimeGuessr #1291 42,086/50,000\nhttps://timeguessr.com'), []);
  });

  it('Travle : détours et indices, parfait, perdu, autres cartes ignorées', () => {
    const r = GAMES.travle.parse(SHARES.travle);
    assert.equal(r.puzzleLabel, '#1442');
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.value, 2);
    assert.equal(r.details.hints, 1);
    assert.equal(r.display, '+2 · 1 indice');
    assert.equal(GAMES.travle.points(r.value, r.details), 60);

    const perfect = GAMES.travle.parse('#travle #1210 +0 (🎌) (Perfect)\n✅✅✅\nhttps://travle.earth/');
    assert.equal(perfect.puzzleDate, '2026-04-07');
    assert.equal(perfect.details.perfect, 1);
    assert.equal(GAMES.travle.points(perfect.value, perfect.details), 100);

    const lost = GAMES.travle.parse('#travle #1442 (hard mode) (2 away)\n🟥🟧✅🟥🟥🟧🟥🟥🟧\nhttps://travle.earth');
    assert.equal(lost.display, 'perdu (à 2 pays)');
    assert.equal(GAMES.travle.points(lost.value, lost.details), 0);
    assert.ok(lost.value > r.value);

    assert.deepEqual(splitShares('#travle_usa #900 +0 (Perfect)\n✅✅\nhttps://travle.earth/usa'), []);
  });

  it('Tradle : numéro → date, échec et mode difficile', () => {
    const r = GAMES.tradle.parse(SHARES.tradle);
    assert.equal(r.puzzleLabel, '#1725');
    assert.equal(r.puzzleDate, '2026-11-25');
    assert.equal(r.display, '3/6');
    assert.equal(GAMES.tradle.points(r.value, r.details), 67);

    const failed = GAMES.tradle.parse('#Tradle #1744 X/6 🙈\n🟩🟩⬜⬜⬜\nhttps://oec.world/en/games/tradle');
    assert.equal(failed.puzzleDate, '2026-12-14');
    assert.equal(failed.details.mode, 'image cachée');
    assert.equal(GAMES.tradle.points(failed.value, failed.details), 0);
  });

  it('refuse un texte incomplet avec un message explicite', () => {
    assert.throws(() => GAMES.flagle.parse('Flagle #12 🏁'), ShareParseError);
    assert.throws(() => GAMES.extraplot.parse('Extraplot · Feb 30, 2026\n1 / 5,000'), /Date du puzzle illisible/);
  });
});

describe('splitShares', () => {
  it('découpe un collage contenant les 10 jeux', () => {
    const all = [
      SHARES.bordivide,
      SHARES.fermi,
      SHARES.extraplot,
      SHARES.roadle,
      SHARES.globle,
      `🌍 ${SHARES['dailygeo-pays']}`,
      SHARES.flagle,
      SHARES.tradle,
      SHARES.flagments,
      SHARES.travle,
    ].join('\n\n');
    const blocks = splitShares(all);
    assert.deepEqual(
      blocks.map((b) => b.game),
      [
        'bordivide',
        'fermi',
        'extraplot',
        'roadle',
        'globle',
        'dailygeo-pays',
        'flagle',
        'tradle',
        'flagments',
        'travle',
      ],
    );
    for (const block of blocks) {
      assert.doesNotThrow(() => GAMES[block.game].parse(block.text));
    }
  });

  it('ignore les URL et le texte sans en-tête de jeu', () => {
    assert.deepEqual(
      splitShares('https://guessdash.com/extraplot https://fermi.gg/s/daily https://roadle.app/ bonjour'),
      [],
    );
  });
});
