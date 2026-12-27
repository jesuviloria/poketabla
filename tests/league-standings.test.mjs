import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLeagueStandings } from '../src/app/shared/league-standings.ts';

const row = (name, points, position, fields = {}) => ({
  name, points, position, popId: '', category: '', wins: 2, losses: 1, ties: 0, ...fields
});
const event = (id, date, players) => ({ id, name: 'Fecha ' + id, date, players });

test('Suma cinco más tres para Jason y conserva posición y puntos de cada fecha', () => {
  const result = buildLeagueStandings([
    event('1', '2028-07-01', [row('Jason', 5, 1, { popId: '001' }), row('Ána  Ruiz', 4, 2)]),
    event('2', '2028-07-02', [row('Ana Ruiz', 5, 1), row('Jason M.', 3, 3, { popId: '001', wins: 1, ties: 1 }),
      row('Jason M.', 1, 9)])
  ]);
  assert.deepEqual(result.map(({ name, points, tournamentsPlayed }) => [name, points, tournamentsPlayed]),
    [['Ana Ruiz', 9, 2], ['Jason M.', 8, 2], ['Jason M.', 1, 1]]);
  const jason = result[1];
  assert.deepEqual([jason.wins, jason.losses, jason.ties, jason.podiums], [3, 2, 1, 2]);
  assert.deepEqual(jason.breakdown, [
    { tournamentId: '2', tournamentName: 'Fecha 2', date: '2028-07-02', rank: 3, points: 3 },
    { tournamentId: '1', tournamentName: 'Fecha 1', date: '2028-07-01', rank: 1, points: 5 }
  ]);
});

test('Desempata por victorias, podios y nombre y no cuenta dos veces un mismo jugador en una fecha', () => {
  const result = buildLeagueStandings([event('1', undefined, [
    row('Alba', 5, 1), row('Beto', 5, 3, { wins: 3 }), row('Zoe', 5, 2),
    row('Ana', 5, 4), row('Beto', 8, 5), row('   ', 20, 1)
  ])]);
  assert.deepEqual(result.map(({ name, position, points }) => [name, position, points]), [
    ['Beto', 1, 5], ['Alba', 2, 5], ['Zoe', 3, 5], ['Ana', 4, 5]
  ]);
  assert.deepEqual(buildLeagueStandings([]), []);
  assert.deepEqual(buildLeagueStandings([event('0', '', [])]), []);
});
