import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';

const {configure, setLocale, t} = await import('./core.js');
const {compile} = await import('./icu.js');
const {pluralCategory} = await import('./plural.js');
const {LOCALES} = await import('./locales.js');

const read = (code) => JSON.parse(readFileSync(new URL(`./locales/${code}.json`, import.meta.url), 'utf8'));
const en = read('en');
const pl = read('pl');
const es = read('es');

// Polish arrived for issue #121: a language is only added when the file carries every string, and
// Polish counts in one, few and many, which the interface's plurals have to follow.

test('Polish carries every English string', () => {
  assert.deepEqual(Object.keys(en).filter((key) => !(key in pl)), []);
});

// Spanish shipped the compression dialog and the game facts in English: nothing asserted it.
test('Spanish carries every English string', () => {
  assert.deepEqual(Object.keys(en).filter((key) => !(key in es)), []);
});

test('every Spanish string is a valid message', () => {
  for (const [key, text] of Object.entries(es)) {
    assert.doesNotThrow(() => compile(text), key);
  }
});

test('every Polish string is a valid message', () => {
  for (const [key, text] of Object.entries(pl)) {
    assert.doesNotThrow(() => compile(text), key);
  }
});

test('Polish plurals say one, few and many', () => {
  configure((code) => (code === 'pl' ? pl : en), en);
  setLocale('pl');
  assert.equal(t('catalog.gameCount', {count: 1}), '1 gra');
  assert.equal(t('catalog.gameCount', {count: 3}), '3 gry');
  assert.equal(t('catalog.gameCount', {count: 22}), '22 gry', 'a 2 at the end wins over the teens rule');
  assert.equal(t('catalog.gameCount', {count: 5}), '5 gier');
  assert.equal(t('catalog.gameCount', {count: 12}), '12 gier');
  assert.equal(t('catalog.gameCount', {count: 0}), '0 gier');
});

// The filter drawer's saved sets name themselves from the facets they hold in the language of the
// moment (browse/FilterDrawer.jsx), so every language carries both strings: no set falls back to
// English halfway down the drawer.
test('every language carries the saved-filter strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['filters.save', 'filters.saved']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('filters.save'), 'Save filter');
  assert.equal(t('filters.saved'), 'Saved');
});

// The downloads list's replace-link row action, its paste dialog and the URL dialog's pasted-block
// count name themselves in every language (downloads/DownloadRow.jsx, downloads/DownloadsScreen.jsx,
// downloads/URLDialog.jsx): no row falls back to English when a link expires in the queue.
test('every language carries the replace-link strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['downloads.action.replaceLink', 'downloads.replaceDetail', 'downloads.replaceTitle', 'urlDialog.links']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('downloads.action.replaceLink'), 'Replace link');
  assert.equal(t('downloads.replaceTitle'), 'Replace the link');
  assert.equal(t('urlDialog.links', { count: 2 }), '2 links ready');
});

// The installed badge on a card (ui/GameCard.jsx) reads from every language, so the mint chip at
// the cover's corner never falls back to English mid-library.
test('every language carries the installed badge string', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.equal(typeof catalog['game.installed'], 'string', `${file} falta game.installed`);
    assert.ok(catalog['game.installed'].length > 0, `${file} game.installed vacía`);
    assert.doesNotThrow(() => compile(catalog['game.installed']), `${file} game.installed`);
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('game.installed'), 'INSTALLED');
});

// The update dialog's Quick/Clean choice (ui/UpdateDialog.jsx) names itself in every language, so
// the mode note above the buttons never falls back to English on a non-English console.
test('every language carries the update mode strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['update.quick', 'update.clean', 'update.modeNote']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('update.quick'), 'Quick update');
  assert.equal(t('update.clean'), 'Clean update');
  assert.equal(t('update.modeNote'), 'Quick keeps the previous version as a backup; Clean removes it after installing.');
});

// The drawer's hide-installed section names itself and its toggle, and the sort menu names the
// installed-first order (browse/FilterDrawer.jsx, state/catalog.js): every language carries the
// three strings, so the section never falls back to English halfway down the list.
test('every language carries the hide-installed strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['filters.hideInstalled', 'filters.installed', 'sort.installed']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('filters.hideInstalled'), 'Hide installed');
  assert.equal(t('filters.installed'), 'Installed');
  assert.equal(t('sort.installed'), 'Installed first');
});

// The drawer's play-time facet and the game page's HowLongToBeat rows name themselves in every
// language (state/catalog.js, game/GameFacts.jsx): no facet heading or facts row of a non-English
// console falls back to English, and every message with a placeholder compiles.
test('every language carries the play-time strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  const keys = ['filters.facet.time', 'filters.time.huge', 'filters.time.long', 'filters.time.medium', 'filters.time.short', 'filters.time.unknown', 'game.facts.completion', 'game.facts.hours', 'game.facts.mainStory'];
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of keys) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('filters.facet.time'), 'Play time');
  assert.equal(t('game.facts.mainStory'), 'Main story');
  assert.equal(t('game.facts.hours', {n: 50}), '50 h');
  assert.equal(t('game.facts.hours', {n: 0.5}), '0.5 h');
});

// The auto power-off setting row (ui/SettingsScreen.jsx) names itself in every language: no
// console left running overnight gets an English-only power-off row. (The queue-finished notice
// this test once guarded with it, downloads.notice.queueDone, went unused and was removed.)
test('every language carries the auto power-off strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['settings.autoPowerOff', 'settings.autoPowerOffDetail']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('settings.autoPowerOff'), 'Turn off when finished');
  assert.equal(t('settings.autoPowerOff'), 'Turn off when finished');
  assert.equal(t('settings.autoPowerOffDetail'), 'The console turns itself off 30 seconds after the download queue has finished.');
});

// The connections row of the settings screen (state/connections.js, ui/SettingsScreen.jsx) names
// itself in every language: no non-English console gets an English-only row under the speed limit.
test('every language carries the connections strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['settings.connections', 'settings.connectionsDetail']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('settings.connections'), 'Connections per download');
  assert.equal(t('settings.connectionsDetail'), 'How many connections one download opens at once. Lower it if the console or the router struggles with 64.');
});

// The page inside the app (downloads/PageBrowser.jsx) names itself and its controller hints in
// every language: no non-English console gets an English-only instruction over the page, and the
// blocked-windows count compiles with its {count} placeholder in all of them.
test('every language carries the in-page browser strings', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['browser.blocked', 'browser.failed', 'browser.help', 'hints.pointer', 'hints.reload', 'hints.scroll']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
      assert.doesNotThrow(() => compile(catalog[key]), `${file} ${key}`);
    }
    assert.ok(catalog['browser.blocked'].includes('{count}'), `${file} browser.blocked sin el contador`);
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('browser.blocked', {count: 3}), '3 windows blocked');
  assert.equal(t('hints.pointer'), 'Move pointer');
});

// The per-feature tests above only check their own strings, so a language could still ship half
// a catalog and pass. This full pass (4.9) covers every file the picker offers.
test('every language carries every English string', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.deepEqual(Object.keys(en).filter((key) => !(key in catalog)), [], `${file} incompleto`);
    for (const [key, text] of Object.entries(catalog)) {
      assert.doesNotThrow(() => compile(text), `${file} ${key}`);
    }
  }
});

// The Ports chip on Homebrew (homebrew/HomebrewScreen.jsx) names itself in every language, so the
// chip beside Emulators never falls back to English on a non-English console.
test('every language carries the ports chip string', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.equal(typeof catalog['homebrew.kind.ports'], 'string', `${file} falta homebrew.kind.ports`);
    assert.ok(catalog['homebrew.kind.ports'].length > 0, `${file} homebrew.kind.ports vacía`);
    assert.doesNotThrow(() => compile(catalog['homebrew.kind.ports']), `${file} homebrew.kind.ports`);
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('homebrew.kind.ports'), 'Ports');
});

// The "DLC included" badge on a card (ui/GameCard.jsx) names itself in every language, so the mark
// at the cover's corner never falls back to English mid-library.
test('every language carries the DLC badge string', () => {
  const dir = new URL('./locales/', import.meta.url);
  const locales = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.equal(typeof catalog['game.dlcIncluded'], 'string', `${file} falta game.dlcIncluded`);
    assert.ok(catalog['game.dlcIncluded'].length > 0, `${file} game.dlcIncluded vacía`);
    assert.doesNotThrow(() => compile(catalog['game.dlcIncluded']), `${file} game.dlcIncluded`);
  }
  configure(read, en);
  setLocale('en');
  assert.equal(t('game.dlcIncluded'), 'DLC included');
});

// Every catalog file the app can load has its LOCALES entry (separators, months, RTL) and the
// other way round: a language without an entry would render dates and numbers in English.
test('the locale files and the LOCALES table list the same languages', () => {
  const dir = new URL('./locales/', import.meta.url);
  const files = readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => file.replace(/\.json$/, '')).sort();
  assert.deepEqual(LOCALES.map((locale) => locale.code).sort(), files);
  for (const locale of LOCALES) {
    assert.ok(typeof locale.name === 'string' && locale.name.length > 0, `${locale.code} sin nombre`);
    assert.equal(typeof locale.percent, 'string', `${locale.code} sin percent`);
    if (locale.date.includes('{MMM}')) assert.equal(locale.months?.length, 12, `${locale.code} meses`);
  }
});

// The nine languages of the 4.9 batch count with their own CLDR rules (plural.js): Czech and
// Romanian inflect, Vietnamese counts zero as singular, the rest take one/other.
test('the 4.9 languages pick the right plural category', () => {
  const cases = [
    ['tr', 1, 'one'], ['tr', 0, 'other'], ['tr', 2, 'other'],
    ['el', 1, 'one'], ['el', 5, 'other'],
    ['cs', 1, 'one'], ['cs', 3, 'few'], ['cs', 0, 'other'], ['cs', 5, 'other'], ['cs', 1.5, 'many'],
    ['hu', 1, 'one'], ['hu', 7, 'other'],
    ['ro', 1, 'one'], ['ro', 0, 'few'], ['ro', 2, 'few'], ['ro', 16, 'few'], ['ro', 20, 'other'], ['ro', 101, 'few'],
    ['sv', 1, 'one'], ['sv', 0, 'other'],
    ['no', 1, 'one'], ['no', 2, 'other'],
    ['da', 1, 'one'], ['da', 0, 'other'], ['da', 2, 'other'],
    ['vi', 0, 'one'], ['vi', 1, 'one'], ['vi', 2, 'other'],
  ];
  for (const [code, n, want] of cases) assert.equal(pluralCategory(code, n), want, `${code} ${n}`);
});

// …and each of their catalogs writes every case its rule can pick in all plural messages: a case
// left out falls back to "other" at runtime (icu.js), which would read wrong.
test('the 4.9 languages write every plural case their rule can pick', () => {
  const dir = new URL('./locales/', import.meta.url);
  const pluralKeys = Object.keys(en).filter((key) => en[key].includes('plural'));
  assert.ok(pluralKeys.length >= 8, `${pluralKeys.length} mensajes con plural`);
  const cases = {
    tr: ['one', 'other'], el: ['one', 'other'], cs: ['one', 'few', 'many', 'other'],
    hu: ['one', 'other'], ro: ['one', 'few', 'other'], sv: ['one', 'other'],
    no: ['one', 'other'], da: ['one', 'other'], vi: ['one', 'other'],
  };
  for (const [code, want] of Object.entries(cases)) {
    const catalog = JSON.parse(readFileSync(new URL(`${code}.json`, dir), 'utf8'));
    for (const key of pluralKeys) {
      const text = catalog[key];
      assert.equal(typeof text, 'string', `${code} falta ${key}`);
      for (const one of want) {
        assert.ok(text.includes(`${one} {`), `${code} ${key}: falta el caso ${one}`);
      }
    }
  }
});
