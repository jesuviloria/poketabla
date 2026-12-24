import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/shared/standings-card.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { renderStandingsCard } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('La imagen incluye los primeros diez jugadores y los datos del torneo', () => {
  const labels = [];
  const ctx = { scale() {}, fillRect() {}, fillText: (text) => labels.push(text) };
  const canvas = { getContext: () => ctx };
  const players = Array.from({ length: 12 }, (_, i) => ({
    position: i + 1, name: 'Jugador ' + (i + 1), points: 20 - i, wins: 3, losses: 2, ties: 1
  }));
  assert.equal(renderStandingsCard(canvas, 'Tienda', { name: 'Copa', season: '2026-Q1', players }), true);
  assert.equal(canvas.width, 1520);
  assert.ok(labels.includes('Tienda'));
  assert.ok(labels.includes('Copa · 2026-Q1'));
  assert.ok(labels.includes('poketabla.com'));
  assert.equal(labels.filter((text) => text.startsWith('Jugador ')).length, 10);
  assert.ok(labels.includes('Jugador 10'));
  assert.ok(!labels.includes('Jugador 11'));
});

test('No se genera una imagen cuando faltan resultados o el navegador no ofrece Canvas 2D', () => {
  const canvas = { getContext: () => null };
  assert.equal(renderStandingsCard(canvas, 'Tienda', { name: 'Copa', players: [] }), false);
  assert.equal(renderStandingsCard(canvas, 'Tienda', { name: 'Copa', players: [{}] }), false);
});
