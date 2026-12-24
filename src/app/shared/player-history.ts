import type { Player, StandingsView } from '../core/models';

const nameKey = (name: string) => name.trim().toLowerCase().normalize('NFD')
  .replace(/n\u0303/g, 'ñ').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ');

export function playerHistory(tournaments: readonly StandingsView['tournaments'][number][], player: Player) {
  const playerName = player.name;
  const playerId = player.popId.trim();
  const key = nameKey(playerName);
  const history = [...tournaments].reverse().flatMap((tournament) => {
    const result = tournament.players.find((row) => playerId
      ? row.popId.trim() === playerId
      : !row.popId.trim() && key && nameKey(row.name) === key);
    if (!result) return [];
    const date = tournament.date && Number.isFinite(Date.parse(tournament.date)) ? tournament.date : null;
    return [{
      tournamentId: tournament.id, tournamentName: tournament.name, season: tournament.season ?? '',
      date, archived: tournament.archived ?? false, rank: result.position,
      points: result.points, wins: result.wins, losses: result.losses, ties: result.ties
    }];
  }).sort((a, b) => {
    if (!a.date) return b.date ? 1 : 0;
    if (!b.date) return -1;
    return Date.parse(b.date) - Date.parse(a.date);
  });

  let totalPoints = 0, podiums = 0, wins = 0, losses = 0, ties = 0;
  for (const row of history) {
    totalPoints += row.points;
    if (row.rank >= 1 && row.rank <= 3) podiums++;
    wins += row.wins;
    losses += row.losses;
    ties += row.ties;
  }
  const games = wins + losses + ties;
  const winRate = games ? Math.round(wins * 1000 / games) / 10 : 0;
  return { playerName, playerId, tournamentsPlayed: history.length, totalPoints, podiums, wins, losses, ties, winRate, history };
}
