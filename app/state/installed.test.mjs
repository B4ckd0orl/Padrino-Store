import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register(new URL("./download-queue-test-loader.mjs", import.meta.url), import.meta.url);

const { installedIds, isInstalledId, refreshInstalled, setInstalledIds } = await import("./installed.js");

test("off the console nothing reads as installed", () => {
  setInstalledIds(null);
  refreshInstalled();
  assert.equal(installedIds().size, 0);
  assert.equal(isInstalledId("PPSA38500"), false);
});

test("a primed set answers with its title ids", () => {
  setInstalledIds(["PPSA38500", "CUSA00000"]);
  assert.equal(isInstalledId("PPSA38500"), true);
  assert.equal(isInstalledId("PPSA00001"), false);
  assert.deepEqual([...installedIds()].sort(), ["CUSA00000", "PPSA38500"]);
});

test("refreshing drops the primed set back to the disk read", () => {
  setInstalledIds(["PPSA38500"]);
  assert.equal(isInstalledId("PPSA38500"), true);
  refreshInstalled();
  assert.equal(installedIds().size, 0);
});
