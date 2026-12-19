// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// An exit that is interrupted is still an exit. BrowsePage freezes the store while the filter drawer
// is open and unfreezes it from AnimatePresence's onExitComplete; if an interrupted exit never
// reports complete, onExitComplete never fires and the store stays frozen for good.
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

// Animations finish at once, and whether they report a clean finish is the test's to decide: an
// interrupted one answers finished: false, as a retarget or a stop does.
const ENGINE = `
class Value {
  constructor(value) { this.value = value; this._handle = 1; }
  setValue(value) { this.value = value; }
  __getValue() { return this.value; }
  destroy() {}
}
const run = (value, {toValue}) => ({
  start(done) {
    value.value = toValue;
    const finished = globalThis.__MOTION_FINISHED__ !== false;
    (globalThis.__MOTION_LOG__ ??= []).push({to: toValue, finished});
    done({finished});
  },
  stop() {}
});
export const Animated = {Value, timing: run, spring: run};
export const View = 'View', Text = 'Text', Image = 'Image';
`;

const ENTRY = `
import {createElement, useState} from 'react';
import Reconciler from 'react-reconciler';
import {motion, AnimatePresence} from './index.js';
export {createElement, useState, Reconciler, motion, AnimatePresence};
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
  const file = join(mkdtempSync(join(tmpdir(), 'motion-presence-')), 'bundle.mjs');
  writeFileSync(file, result.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}

/** A legacy root (as the bridge uses) with a DevTools hook, enough to mount and re-render. */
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
    // Layout effects, the microtask that starts animations, and their callbacks all settle here.
    async flush() {
      for (let i = 0; i < 6; i++) {
        reconciler.flushPassiveEffects();
        await new Promise((resolve2) => setTimeout(resolve2, 0));
      }
    },
  };
}

test('an interrupted exit still completes presence, so the store cannot stay frozen', async () => {
  const lib = await load();
  const {createElement: h, useState, Reconciler, motion, AnimatePresence} = lib;
  const view = renderer(lib);

  let exits = 0;
  let show;
  function Root() {
    const [visible, setVisible] = useState(true);
    show = setVisible;
    return h(AnimatePresence, {onExitComplete: () => exits++},
      visible ? h(motion.View, {key: 'box', initial: {x: 0}, animate: {x: 10}, exit: {x: 20}}) : null);
  }

  view.render(h(Root, null));
  await view.flush();
  assert.equal(exits, 0, 'nothing has left yet');

  // The drawer closes and its exit animation is interrupted: the engine answers finished: false.
  globalThis.__MOTION_FINISHED__ = false;
  show(false);
  await view.flush();
  assert.equal(exits, 1,
    'an interrupted exit is still an exit: onExitComplete must fire or BrowsePage never unfreezes');

  // A clean exit must keep working as before.
  globalThis.__MOTION_FINISHED__ = true;
  show(true);
  await view.flush();
  show(false);
  await view.flush();
  assert.equal(exits, 2, 'a clean exit completes too');
});
