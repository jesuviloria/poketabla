import type { Tournament } from '../core/models';

export function tournamentsInArchiveView<T extends Pick<Tournament, 'archived'>>(tournaments: T[], archived: boolean): T[] {
  return tournaments.filter((tournament) => (tournament.archived === true) === archived);
}
