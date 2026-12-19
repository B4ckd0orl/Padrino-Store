// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// The engine hands animations out of a fixed pool (ERUI_MAX_ANIM_VALUES, 1024) and throws when it is
// full. runApplies() starts every element's animations from one loop with no guard, so one element
// that cannot allocate abandons the rest of its batch: those never animate, never finish and never
// complete their presence. The store then stops responding with no pattern at all.
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const er = process.env.PS5_REACT_ER ?? resolve(here, '../../../.deps/embeddedReact');
const modules = resolve(er, 'bridges/quickjs/js/node_modules');
const esbuild = createRequire(resolve(modules, 'x.js'))('esbuild');

// Animations finish at once and record what ran. Allocating the pool's worth of values throws, as
// the real engine does when ERUI_MAX_ANIM_VALUES is spent.
const ENGINE = `
class Value {
  constructor(value) {
    const made = (globalThis.__MOTION_POOL_CREATED__ = (globalThis.__MOTION_POOL_CREATED__ ?? 0) + 1);
    if (made === globalThis.__MOTION_POOL_FAIL_AT__) {
      throw new Error('motion: the engine Animated.Value pool is full');
    }
    this.value = value; this._handle = 1;
  }
  setValue(value) { this.value = value; }
  __getValue() { return this.value; }
  destroy() {}
}
const run = (value, {toValue}) => ({
  start(done) { (globalThis.__MOTION_LOG__ ??= []).push(toValue); value.value = toValue; done({finished: true}); },
  stop() {}
});
export const Animated = {Value, timing: run, spring: run};
export const View = 'View', Text = 'Text', Image = 'Image';
`;

const ENTRY = `
import {createElement} from 'react';
import Reconciler from 'react-reconciler';
import {motion} from './index.js';
export {createElement, Reconciler, motion};
`;

async function load() {
  const result = await esbuild.build({
    stdin: {contents: ENTRY, resolveDir: here, loader: 'js'},
    bundle: true, write: false, format: 'esm', platform: 'node', nodePaths: [modules],
    define: {'process.env.NODE_ENV': '"production"'}, logLevel: 'silent',
    alias: {react: resolve(modules, 'react')},
    plugins: [{
      name: 'engine',
      setup(build) {
        build.onResolve({filter: /^embedded-react$/}, () => ({path: 'engine', namespace: 'engine'}));
        build.onLoad({filter: /.*/, namespace: 'engine'}, () => ({contents: ENGINE, loader: 'js'}));
      },
    }],
  });
  globalThis.screen ??= {width: 1280, height: 720};
  const file = join(mkdtempSync(join(tmpdir(), 'motion-batch-')), 'bundle.mjs');
  writeFileSync(file, result.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}

function renderer({Reconciler}) {
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, checkDCE() {},
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onCommitFiberRoot() {},
  };
  const reconciler = Reconciler({
    supportsMutation: true, isPrimaryRenderer: true, noTimeout: -1, supportsMicrotasks: true,
    scheduleMicrotask: queueMicrotask, scheduleTimeout: setTimeout, cancelTimeout: clearTimeout,
    createInstance: (type, props) => ({type, props}),
    createTextInstance: text => ({text}), appendInitialChild() {}, appendChild() {}, appendChildToContainer() {},
    insertBefore() {}, insertInContainerBefore() {}, removeChild() {}, removeChildFromContainer() {},
    finalizeInitialChildren: () => false, prepareUpdate: () => true,
    commitUpdate(node, payload, type, previous, next) { node.props = next; },
    commitTextUpdate() {}, resetTextContent() {}, shouldSetTextContent: () => false,
    getRootHostContext: () => ({}), getChildHostContext: context => context, getPublicInstance: node => node,
    prepareForCommit: () => null, resetAfterCommit() {}, preparePortalMount: () => {}, clearContainer() {},
    getCurrentEventPriority: () => 16, getInstanceFromNode: () => null, beforeActiveInstanceBlur() {},
    afterActiveInstanceBlur() {}, prepareScopeUpdate() {}, getInstanceFromScope: () => null, detachDeletedInstance() {},
  });
  reconciler.injectIntoDevTools({bundleType: 0, version: '18.3.1', rendererPackageName: 'test'});
  const root = reconciler.createContainer({}, 0, null, false, null, '', console.error, null);
  return {
    render(element) {
      reconciler.updateContainer(element, root, null, null);
      reconciler.flushPassiveEffects();
    },
    async flush() {
      for (let i = 0; i < 6; i++) {
        reconciler.flushPassiveEffects();
        await new Promise((resolve2) => setTimeout(resolve2, 0));
      }
    },
  };
}

test('one element that cannot allocate must not abandon the rest of its batch', async () => {
  const lib = await load();
  const {createElement: h, Reconciler, motion} = lib;
  const view = renderer(lib);

  // Three cards mount together, as a row of the store does. The second one finds the pool spent.
  globalThis.__MOTION_POOL_CREATED__ = 0;
  globalThis.__MOTION_POOL_FAIL_AT__ = 2;
  globalThis.__MOTION_LOG__ = [];

  const card = (key) => h(motion.View, {key, initial: {x: 0}, animate: {x: 10}});
  view.render(h(motion.View, null, card('a'), card('b'), card('c')));
  await view.flush();

  assert.equal(globalThis.__MOTION_LOG__.length, 2,
    'the cards before and after the failing one must both animate; '
    + `got ${JSON.stringify(globalThis.__MOTION_LOG__)}`);
});
