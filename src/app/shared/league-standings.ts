import type { Player, StandingsView } from '../core/models';

interface LeagueEntry {
  tournamentId: string;
  tournamentName: string;
  date?: string;
  rank: number;
  points: number;
}

export interface LeaguePlayer extends Player {
  key: string;
  tournamentsPlayed: number;
  podiums: number;
  breakdown: LeagueEntry[];
}

export function buildLeagueStandings(tournaments: readonly StandingsView['tournaments'][number][]): LeaguePlayer[] {
  const standings = new Map<string, LeaguePlayer>();
  const dated = [...tournaments].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  for (const tournament of dated) {
    const seen = new Set<string>();
    for (const result of tournament.players) {
      const popId = result.popId.trim();
      const name = result.name.trim().toLowerCase().normalize('NFD')
        .replace(/n\u0303/g, 'ñ').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ');
      if (!popId && !name) continue;
      const key = popId ? 'id:' + popId : 'name:' + name;
      if (seen.has(key)) continue;
      seen.add(key);
      let player = standings.get(key);
      if (!player) {
        player = { key, name: result.name, popId, category: '', position: 0,
          points: 0, wins: 0, losses: 0, ties: 0, tournamentsPlayed: 0, podiums: 0, breakdown: [] };
        standings.set(key, player);
      }
      player.points += result.points;
      player.wins += result.wins;
      player.losses += result.losses;
      player.ties += result.ties;
      player.tournamentsPlayed++;
      if (result.position >= 1 && result.position <= 3) player.podiums++;
      player.breakdown.push({ tournamentId: tournament.id, tournamentName: tournament.name,
        date: tournament.date, rank: result.position, points: result.points });
    }
  }
  return [...standings.values()].sort((a, b) => b.points - a.points || b.wins - a.wins ||
    b.podiums - a.podiums || a.name.localeCompare(b.name, 'es'))
    .map((player, index) => ({ ...player, position: index + 1 }));
}
