import { isUtf8 } from 'node:buffer';
import XLSX from 'xlsx';

const maxRows = 5000;
const utf8Bom = Buffer.from([0xef, 0xbb, 0xbf]);
const fold = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
const header = (value) => fold(value).replace(/[^a-z0-9]/g, '');
const fields = {
  name: ['jugador', 'nombre', 'player'],
  popId: ['popid', 'id'],
  category: ['categoria', 'division'],
  points: ['puntos', 'points'],
  wins: ['victorias', 'wins', 'w'],
  losses: ['derrotas', 'losses', 'l'],
  ties: ['empates', 'ties', 't']
};
const statFields = ['wins', 'losses', 'ties', 'points'];

export function readPlayers(buffer, extension) {
  let rows;
  try {
    const input = extension === '.csv' && !buffer.subarray(0, utf8Bom.length).equals(utf8Bom) && isUtf8(buffer)
      ? Buffer.concat([utf8Bom, buffer]) : buffer;
    const book = XLSX.read(input, { type: 'buffer', raw: true, sheetRows: maxRows + 2, sheets: 0 });
    const sheet = book.Sheets[book.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: true });
  } catch {
    throw new Error('No se pudo leer el archivo. Usa una hoja Excel o CSV válida.');
  }
  if (rows.length > maxRows + 1) throw new Error('El archivo admite hasta 5.000 filas de datos.');
  const headers = (rows.shift() ?? []).map(header);
  const columns = Object.fromEntries(Object.entries(fields).map(([key, aliases]) =>
    [key, headers.findIndex((label) => aliases.includes(label))]));
  if (columns.name === -1 || columns.points === -1) {
    throw new Error('La primera fila debe incluir las columnas Jugador y Puntos.');
  }
  const players = [];
  for (const [index, row] of rows.entries()) {
    if (!row.some((value) => String(value).trim())) continue;
    const value = (key) => String(row[columns[key]] ?? '').trim();
    const player = { name: value('name'), popId: value('popId'), category: value('category') };
    const rowNumber = index + 2;
    if (!player.name || player.name.length > 120 || player.popId.length > 40 || player.category.length > 60) {
      throw new Error('Revisa el nombre, POP ID y categoría de la fila ' + rowNumber + '.');
    }
    for (const key of statFields) {
      const raw = value(key);
      if ((!raw && key === 'points') || (raw && !/^\d+$/.test(raw)) || Number(raw) > 1_000_000) {
        throw new Error('Los puntos y resultados deben ser enteros entre 0 y 1.000.000 (fila ' + rowNumber + ').');
      }
      player[key] = Number(raw);
    }
    players.push(player);
  }
  if (!players.length) throw new Error('La hoja no contiene jugadores.');
  mergePlayers([], players, false);
  return players;
}

export function mergePlayers(existing, incoming, accumulate) {
  const players = existing.map((player) => ({ ...player }));
  const seen = new Set();
  for (const row of incoming) {
    const byName = (player) => fold(player.name) === fold(row.name);
    const matches = players.filter((player) => row.popId ? player.popId === row.popId : byName(player));
    if (row.popId && !matches.length) matches.push(...players.filter((player) => !player.popId && byName(player)));
    if (matches.length > 1) throw new Error('Hay más de un jugador llamado ' + row.name + '. Incluye el POP ID.');
    const match = matches[0];
    if (match && (!accumulate || seen.has(match))) {
      throw new Error('Hay un jugador repetido en el archivo: ' + row.name + '.');
    }
    if (!match) {
      const added = { ...row };
      players.push(added);
      seen.add(added);
    } else {
      match.name = row.name;
      if (row.popId) match.popId = row.popId;
      if (row.category) match.category = row.category;
      for (const key of statFields) match[key] += row[key];
      seen.add(match);
    }
  }
  return players;
}

export function standings(players) {
  return [...players].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name, 'es'))
    .map((player, index) => ({ ...player, position: index + 1 }));
}

export function template() {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Jugador', 'POP ID', 'Categoría', 'Victorias', 'Empates', 'Derrotas', 'Puntos'],
    ['Ana Ejemplo', '0001234', 'Máster', 2, 1, 0, 7]
  ]), 'Resultados');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}
