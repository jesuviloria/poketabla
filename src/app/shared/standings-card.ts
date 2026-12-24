import type { Player, Tournament } from '../core/models';

type CardTournament = Pick<Tournament, 'name' | 'season'> & { players: Player[] };

export function renderStandingsCard(canvas: HTMLCanvasElement, storeName: string, tournament: CardTournament) {
  const players = tournament.players.slice(0, 10);
  if (!players.length) return false;

  const width = 760;
  const height = 256 + 44 * players.length;
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const navy = '#0b1834';
  const gold = '#f4c430';
  const text = (value: string | number, x: number, y: number, size: number, color: string, bold = false,
    align: CanvasTextAlign = 'left', maxWidth = width - 64) => {
    ctx.fillStyle = color;
    ctx.font = (bold ? 'bold ' : '') + size + 'px Arial, sans-serif';
    ctx.textAlign = align;
    ctx.fillText(String(value), x, y, maxWidth);
  };
  const fill = (color: string, y: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, width, h);
  };
  ctx.scale(2, 2);
  fill('#ffffff', 0, height);
  fill(navy, 0, 152);
  fill(gold, 152, 5);
  text('POKETABLA  /  CLASIFICACIÓN', 32, 37, 18, gold, true);
  text(storeName, 32, 85, 36, '#ffffff', true);
  text(tournament.name + (tournament.season ? ' · ' + tournament.season : ''), 32, 124, 22, '#ffffff');

  const columns = [32, 105, 487, 567, 637, 699];
  ['#', 'Jugador', 'Puntos', 'V', 'D', 'E'].forEach((label, index) =>
    text(label, columns[index], 194, 18, navy, true, index < 2 ? 'left' : 'center'));
  players.forEach((player, index) => {
    const y = 205 + index * 44;
    if (index % 2 === 0) fill('#f1f5f9', y, 44);
    [player.position, player.name, player.points, player.wins, player.losses, player.ties].forEach((value, col) =>
      text(value, columns[col], y + 29, 20, navy, col === 2, col < 2 ? 'left' : 'center', col === 1 ? 320 : 70));
  });
  fill(navy, height - 51, 51);
  text('poketabla.com', 32, height - 19, 18, gold, true);
  return true;
}
