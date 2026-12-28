// C4, bench de arranque: cuánto cuesta montar el catálogo antes de que el jugador vea la primera
// pantalla, medido con los mismos módulos que lleva el bundle de la consola (los nativos quedan
// stubbed por el loader de tests). Los números deciden si compensa partir el parseo del paquete
// entre frames (P4): si el arranque se mide en decenas de ms, partirlo añade complejidad a cambio
// de nada; si se cuela en los cientos, merece la pena.
// Uso: node tools/bench-catalog.mjs
import { register } from 'node:module';
import { performance } from 'node:perf_hooks';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

register(new URL('../app/state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const round = (n) => n >= 100 ? Math.round(n) : n.toFixed(1);
const time = async (fn) => {
  const start = performance.now();
  const value = await fn();
  return { ms: performance.now() - start, value };
};
const bytes = (relative) => {
  try { return statSync(fileURLToPath(new URL(relative, import.meta.url))).size; } catch { return 0; }
};
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
/** Median of `runs` timed calls: the first one pays for the warm-up. */
const median = (runs, fn) => {
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
};

const loaded = {};
const marks = [];
const step = async (label, relative, run) => {
  const { ms, value } = await time(run);
  loaded[label] = value;
  marks.push({ label, ms, bytes: bytes(relative) });
  return value;
};

await step('data/catalog.js (el paquete del catálogo)', '../app/data/catalog.js', () => import('../app/data/catalog.js'));
await step('data/homebrew-snapshot.js (copia de la lista)', '../app/data/homebrew-snapshot.js', () => import('../app/data/homebrew-snapshot.js'));
await step('data/ratings.js', '../app/data/ratings.js', () => import('../app/data/ratings.js'));
await step('data/hltb.js', '../app/data/hltb.js', () => import('../app/data/hltb.js'));
await step('data/formats.js', '../app/data/formats.js', () => import('../app/data/formats.js'));
await step('data/curate.js', '../app/data/curate.js', () => import('../app/data/curate.js'));
await step('data/cover-local.js (portadas locales)', '../app/data/cover-local.js', () => import('../app/data/cover-local.js'));
await step('i18n/core.js (28 idiomas)', '../app/i18n/core.js', () => import('../app/i18n/core.js'));
await step('state/homebrew.js', '../app/state/homebrew.js', () => import('../app/state/homebrew.js'));
await step('state/catalog.js (índice + derivación de arte)', '../app/state/catalog.js', () => import('../app/state/catalog.js'));

const { NO_FILTERS, filterGames, sortGames, showcase, getGame } = loaded['state/catalog.js (índice + derivación de arte)'];
const { games, twins } = loaded['data/catalog.js (el paquete del catálogo)'];
const { matchesQuery, queryWords } = await import('../app/state/query.js');

const listed = filterGames({ filters: NO_FILTERS, query: '', wishlist: [] });
const lookup = () => { for (let i = 0; i < 1000; i++) getGame(listed[i % listed.length].id); };
lookup();

// The cold search pays for the haystacks it builds; every later one is warm.
const coldSearch = await time(() => filterGames({ filters: NO_FILTERS, query: 'a', wishlist: [] }));
const withQuery = coldSearch.value;
const words = queryWords('port');
const matchAll = () => { for (const game of listed) matchesQuery(game, words); };
matchAll();

const queries = [
  ['filterGames sin filtros', () => filterGames({ filters: NO_FILTERS, query: '', wishlist: [] })],
  ['filterGames con una letra (índice tibio)', () => filterGames({ filters: NO_FILTERS, query: 'a', wishlist: [] })],
  ['matchesQuery de todos los juegos', matchAll],
  ['sortGames por añadido', () => sortGames(listed, 'added')],
  ['showcase + getGame (la primera pantalla)', () => { showcase(listed, 12); lookup(); }]
];

console.log('C4 — bench de arranque (node ' + process.version + ')');
console.log('');
console.log('carga de módulos');
for (const { label, ms, bytes: size } of marks) {
  console.log(`  ${round(ms).toString().padStart(7)} ms  ${size ? mb(size).padStart(9) : '        -'}  ${label}`);
}
console.log('');
console.log('consultas (mediana de 9 pasadas)');
for (const [label, fn] of queries) console.log(`  ${median(9, fn).toFixed(2).padStart(7)} ms  ${label}`);
console.log(`  ${round(coldSearch.ms).toString().padStart(7)} ms  primera búsqueda en frío (construye los índices de texto)`);
console.log('');
console.log(`juegos listados ${listed.length} · con una letra ${withQuery.length} · ediciones ${twins.length} · entradas ${games.length}`);
console.log(`heap tras el arranque ${mb(process.memoryUsage().heapUsed)} · rss ${mb(process.memoryUsage().rss)}`);
console.log('');
const load = marks.reduce((sum, mark) => sum + mark.ms, 0);
const data = marks.filter((mark) => mark.label.startsWith('data/')).reduce((sum, mark) => sum + mark.ms, 0);
console.log(`arranque total ${round(load)} ms — paquete de datos ${round(data)} ms, estado ${round(load - data)} ms (V8 en escritorio; la consola corre QuickJS)`);
console.log(`la primera pantalla no puede mostrarse sin el catálogo entero: partir el parseo entre frames (P4) retrasaría la lista en vez de acelerarla`);
