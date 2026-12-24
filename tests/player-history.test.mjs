import assert from 'node:assert/strict';
import { test } from 'node:test';
import { playerHistory } from '../src/app/shared/player-history.ts';

const player = (props = {}) => ({
  name: 'Ana López', popId: '0042', category: '', position: 2, points: 7, wins: 2, losses: 0, ties: 1, ...props
});
const tournament = (id, players, props = {}) => ({
  id, name: 'Torneo ' + id, active: true, playerCount: players.length, players, ...props
});

test('El POP ID conserva ceros y encuentra el historial aunque cambie el nombre, sin fusionar homónimos', () => {
  const history = playerHistory([
    tournament('viejo', [player({ name: 'Ana Pérez', position: 3 })], { date: '2025-08-01', archived: true, season: '2025-Q3' }),
    tournament('otro', [player({ popId: '42' }), player({ popId: '' })]),
    tournament('nuevo', [player({ position: 4, points: 3, wins: 1, losses: 1, ties: 0 })], { date: '2026-01-01' })
  ], player());
  assert.deepEqual(history, {
    playerName: 'Ana López', playerId: '0042', tournamentsPlayed: 2, totalPoints: 10, podiums: 1,
    wins: 3, losses: 1, ties: 1, winRate: 60,
    history: [
      { tournamentId: 'nuevo', tournamentName: 'Torneo nuevo', season: '', date: '2026-01-01', archived: false,
        rank: 4, points: 3, wins: 1, losses: 1, ties: 0 },
      { tournamentId: 'viejo', tournamentName: 'Torneo viejo', season: '2025-Q3', date: '2025-08-01', archived: true,
        rank: 3, points: 7, wins: 2, losses: 0, ties: 1 }
    ]
  });
});

test('Sin POP ID usa nombre normalizado y no mezcla jugadores con un ID propio', () => {
  const result = playerHistory([
    tournament('podio', [player(), player({ popId: '', name: '  ANA   LOPEZ  ', position: 1 })]),
    tournament('homonima', [player()]),
    tournament('sin-partidas', [player({ popId: '', position: 0, points: 0, wins: 0, losses: 0, ties: 0 })])
  ], player({ popId: ' ' }));
  assert.equal(result.playerId, '');
  assert.equal(result.tournamentsPlayed, 2);
  assert.equal(result.podiums, 1);
  assert.equal(result.winRate, 66.7);
});

test('Ordena por fecha descendente y usa el orden inverso del listado para fechas ausentes o inválidas', () => {
  const tournaments = [
    tournament('reciente', [player()], { date: '2026-05-01' }),
    tournament('sin-fecha', [player()]),
    tournament('anterior', [player()], { date: '2026-01-01' }),
    tournament('invalida', [player()], { date: 'no es una fecha' })
  ];
  const result = playerHistory(tournaments, player());
  assert.deepEqual(result.history.map(({ tournamentId, date }) => [tournamentId, date]), [
    ['reciente', '2026-05-01'], ['anterior', '2026-01-01'], ['invalida', null], ['sin-fecha', null]
  ]);
  assert.equal(tournaments[0].id, 'reciente');
});

test('Devuelve 0% sin partidas y un historial vacío cuando no hay coincidencias', () => {
  const noGames = player({ wins: 0, losses: 0, ties: 0 });
  assert.equal(playerHistory([tournament('sin-partidas', [noGames])], noGames).winRate, 0);
  assert.deepEqual(playerHistory([], player()), {
    playerName: 'Ana López', playerId: '0042', tournamentsPlayed: 0, totalPoints: 0,
    podiums: 0, wins: 0, losses: 0, ties: 0, winRate: 0, history: []
  });
});
