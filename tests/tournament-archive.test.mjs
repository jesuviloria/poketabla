import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/shared/tournament-archive.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { tournamentsInArchiveView } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('Las vistas de activos y archivo separan los torneos sin cambiar su orden ni sus resultados', () => {
  const current = { id: 'current', archived: false };
  const archived = { id: 'past', archived: true, season: '2026-Q1', players: [{ name: 'Ana' }] };
  const other = { id: 'other', archived: false };
  const list = [current, archived, other];
  assert.deepEqual(tournamentsInArchiveView(list, false), [current, other]);
  assert.deepEqual(tournamentsInArchiveView(list, true), [archived]);
});

test('Los torneos de la API anterior aparecen fuera del archivo y cada vista puede estar vacía', () => {
  const legacy = { id: 'legacy', active: true };
  assert.deepEqual(tournamentsInArchiveView([legacy], false), [legacy]);
  assert.deepEqual(tournamentsInArchiveView([legacy], true), []);
  assert.deepEqual(tournamentsInArchiveView([{ archived: true }], false), []);
  assert.deepEqual(tournamentsInArchiveView([], false), []);
});
