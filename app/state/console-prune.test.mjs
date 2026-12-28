// B2, la poda selectiva de console.log: la app solo puede imprimir en la consola de la PS5, así que
// cada línea tiene que valer la pena. Se quedan como están las averías, las negativas y el rastro de
// una descarga (además de las líneas que un test verifica); las que solo repiten un número que la
// pantalla ya enseña (contadores de arranque, "borrado", la velocidad reimpresa cada 30 s) pasan por
// debug(), que imprime solo con `padrino.debug = "1"` en los datos de la app. Este test impide que la
// poda se deshaga en silencio y que una línea protegida se escape al interruptor.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { test } from 'node:test';
import { debug } from './debug-log.js';

const APP = fileURLToPath(new URL('..', import.meta.url));

function source(relative) {
  return readFileSync(join(APP, relative), 'utf8');
}

/** Every .js/.jsx of the app that is not a test, as { file: text }. */
function sources() {
  const out = {};
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.jsx?$/.test(entry.name) && !entry.name.endsWith('.test.mjs')) out[path.slice(APP.length).replace(/\\/g, '/')] = readFileSync(path, 'utf8');
    }
  };
  walk(APP);
  return out;
}

/** The lines of `file` that carry `fragment` and one of the two printers. */
function linesWith(file, fragment) {
  return source(file).split('\n').map((line, index) => ({ line: index + 1, text: line })).filter(({ text }) => text.includes(fragment) && (text.includes('console.log') || text.includes('debug(')));
}

test('debug() imprime solo con la bandera puesta', () => {
  const printed = [];
  const original = console.log;
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  console.log = (message) => printed.push(String(message));
  try {
    delete globalThis.localStorage;
    debug('sin la bandera');
    assert.deepEqual(printed, [], 'sin localStorage no se imprime nada');
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: (key) => key === 'padrino.debug' ? '1' : null }, configurable: true, writable: true
    });
    debug('con la bandera');
    assert.deepEqual(printed, ['con la bandera'], 'la bandera enciende la línea');
  } finally {
    console.log = original;
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  }
});

test('las seis líneas podadas pasan por debug() y no por console.log()', () => {
  const gated = [
    ['index.jsx', 'first screen after'],
    ['state/homebrew.js', 'apps listed'],
    ['state/pkg-helper.js', 'started on port'],
    ['files/useFiles.js', 'installed, so deleted'],
    ['files/useFiles.js', '[files] deleted '],
    ['state/download-queue.js', 'the console fetched']
  ];
  for (const [file, fragment] of gated) {
    const hits = linesWith(file, fragment);
    assert.ok(hits.length > 0, `${file}: la línea "${fragment}" sigue ahí`);
    for (const { line, text } of hits) {
      assert.ok(!text.includes('console.log'), `${file}:${line} volvió a console.log`);
      assert.ok(text.includes('debug('), `${file}:${line} no pasa por debug()`);
    }
  }
});

test('las líneas que un test y la consola de la PS5 necesitan siguen en console.log()', () => {
  const kept = [
    ['state/download-queue.js', 'the host answers'],
    ['state/download-queue.js', 'not streamed, its first bytes are not a PKG'],
    ['state/download-queue.js', 'did not start'],
    ['state/download-queue.js', 'its query names'],
    ['state/catalog.js', 'not applied'],
    ['index.jsx', 'catalog: '],
    ['index.jsx', 'version ']
  ];
  for (const [file, fragment] of kept) {
    const hits = linesWith(file, fragment);
    assert.ok(hits.length > 0, `${file}: la línea "${fragment}" sigue ahí`);
    for (const { line, text } of hits) {
      assert.ok(text.includes('console.log'), `${file}:${line} se escapó al interruptor de debug()`);
    }
  }
});

test('el total de console.* de la app no vuelve a la línea de partida', () => {
  let total = 0;
  for (const text of Object.values(sources())) {
    total += (text.match(/console\.(log|warn|error)\b/g) || []).length;
  }
  // Línea de partida antes de la poda: 161 (inventario `tools`-sin-tests), seis líneas podadas y
  // una sola consola nueva, la de debug-log.js.
  assert.ok(total <= 156, `console.* de la app: ${total}, la poda no puede deshacerse (línea de partida 161)`);
});
