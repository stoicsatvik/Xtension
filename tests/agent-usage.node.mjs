import { test } from "node:test";
import assert from "node:assert/strict";
import { registerUsage, USAGE_KEY, USAGE_TYPE } from "../agent/usage.js";

const self = "a".repeat(32);
const demo = "b".repeat(32);
const other = "c".repeat(32);

function fixture() {
  let timestamp = 100;
  let storage = {};
  const event = () => ({ addListener(fn) { this.fire = fn; } });
  const onMessage = event();
  const onMessageExternal = event();
  const onUninstalled = event();
  const api = {
    runtime: {
      id: self, onMessage, onMessageExternal,
      getURL: (file) => "chrome-extension://" + self + "/" + file
    },
    storage: {
      local: {
        get: async (key) => ({ [key]: structuredClone(storage[key]) }),
        set: async (patch) => { storage = { ...storage, ...structuredClone(patch) }; }
      }
    },
    management: {
      get: async (id) => (id === demo ? { id, type: "extension" } : null),
      onUninstalled
    }
  };
  registerUsage(api, () => ++timestamp);
  const internal = (type, id = demo, sender = { id: self, url: api.runtime.getURL("dashboard.html") }) =>
    new Promise((resolve) => onMessage.fire({ type, extensionId: id }, sender, resolve));
  const external = (kind, id = demo, payload = { type: USAGE_TYPE, kind }, url = "chrome-extension://" + id + "/popup.html") =>
    new Promise((resolve) => onMessageExternal.fire(payload, { id, url }, resolve));
  return { internal, external, onUninstalled, entries: () => storage[USAGE_KEY] ?? {} };
}

test("requires explicit pairing and starts with no observed activity", async () => {
  const f = fixture();
  assert.equal((await f.external("popup-open")).ok, false);
  assert.equal((await f.internal("usage:pair", other)).ok, false);
  assert.equal((await f.internal("usage:pair", demo, { id: self, url: "https://example.com" })).ok, false);
  assert.equal((await f.internal("usage:pair")).ok, true);
  assert.deepEqual(f.entries()[demo], { pairedAt: 101, lastUsedAt: null, counts: { "popup-open": 0, "feature-use": 0 } });
});

test("rejects spoofed identity, webpage origin, unexpected action and content fields", async () => {
  const f = fixture();
  await f.internal("usage:pair");
  assert.equal((await f.external("popup-open", other, { type: USAGE_TYPE, kind: "popup-open", extensionId: demo })).ok, false);
  assert.equal((await f.external("popup-open", other)).ok, false);
  assert.equal((await f.external("popup-open", demo, { type: USAGE_TYPE, kind: "popup-open" }, "https://example.com")).ok, false);
  assert.equal((await f.external("clipboard-value")).ok, false);
  assert.equal((await f.external("feature-use", demo, { type: USAGE_TYPE, kind: "feature-use", text: "not allowed" })).ok, false);
  assert.equal(f.entries()[demo].lastUsedAt, null);
});

test("serializes concurrent events, stores only bounded counters and erases on unpair", async () => {
  const f = fixture();
  await f.internal("usage:pair");
  const responses = await Promise.all([f.external("popup-open"), f.external("feature-use"), f.external("feature-use")]);
  assert.ok(responses.every(({ ok }) => ok));
  assert.deepEqual(f.entries()[demo], { pairedAt: 101, lastUsedAt: 104, counts: { "popup-open": 1, "feature-use": 2 } });
  await f.internal("usage:pair");
  assert.equal(f.entries()[demo].counts["feature-use"], 2, "pairing again does not erase counts");
  assert.equal((await f.internal("usage:forget")).ok, true);
  assert.deepEqual(f.entries(), {});
  assert.equal((await f.external("popup-open")).ok, false);
});

test("an uninstall clears the old pairing before later events", async () => {
  const f = fixture();
  await f.internal("usage:pair");
  await f.external("popup-open");
  f.onUninstalled.fire(demo);
  assert.equal((await f.external("popup-open")).ok, false);
  assert.deepEqual(f.entries(), {});
});
