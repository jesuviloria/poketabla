import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { DOCUMENT, Injector, runInInjectionContext } from '@angular/core';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/core/theme.service.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, experimentalDecorators: true }
});
const moduleText = outputText.replace("'@angular/core'", JSON.stringify(import.meta.resolve('@angular/core')));
const { ThemeService } = await import('data:text/javascript;base64,' + Buffer.from(moduleText).toString('base64'));

function setup(preference, systemDark, blocked = false) {
  const storage = new Map(preference === null ? [] : [['poketabla-theme', preference]]);
  const rootClasses = new Set();
  const document = {
    defaultView: {
      get localStorage() {
        if (blocked) throw new Error('Storage blocked');
        return { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
      },
      matchMedia(query) {
        assert.equal(query, '(prefers-color-scheme: dark)');
        return { matches: systemDark };
      }
    },
    documentElement: { classList: { toggle: (name, active) => active ? rootClasses.add(name) : rootClasses.delete(name) } }
  };
  const injector = Injector.create({ providers: [{ provide: DOCUMENT, useValue: document }] });
  const theme = runInInjectionContext(injector, () => new ThemeService());
  return { theme, rootClasses, storage };
}

test('La preferencia explícita prevalece sobre el tema del sistema', () => {
  const dark = setup('dark', false);
  assert.equal(dark.theme.dark(), true);
  assert.equal(dark.rootClasses.has('dark-theme'), true);
  const light = setup('light', true);
  assert.equal(light.theme.dark(), false);
  assert.equal(light.rootClasses.has('dark-theme'), false);
});

test('Sin una preferencia válida sigue el sistema y cada cambio manual se guarda', () => {
  const { theme, rootClasses, storage } = setup(null, true);
  assert.equal(theme.dark(), true);
  assert.equal(storage.has('poketabla-theme'), false);
  theme.toggle();
  assert.equal(theme.dark(), false);
  assert.equal(rootClasses.has('dark-theme'), false);
  assert.equal(storage.get('poketabla-theme'), 'light');
  theme.toggle();
  assert.equal(rootClasses.has('dark-theme'), true);
  assert.equal(storage.get('poketabla-theme'), 'dark');
  assert.equal(setup('invalid', false).theme.dark(), false);
});

test('El interruptor funciona aunque el navegador bloquee el almacenamiento', () => {
  const { theme, rootClasses } = setup(null, false, true);
  theme.toggle();
  assert.equal(theme.dark(), true);
  assert.equal(rootClasses.has('dark-theme'), true);
});
