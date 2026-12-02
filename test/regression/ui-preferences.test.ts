// Verifies saved UI preferences with a stubbed localStorage.
import assert from "node:assert/strict";
import test from "node:test";
import { loadPreference, savePreference } from "../../src/app/ui-preferences";

test("preferences fall back when storage is missing and round-trip when present", () => {
  assert.equal(loadPreference("x", true), true);
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } });
  try {
    assert.equal(loadPreference("x", true), true);
    savePreference("x", false);
    assert.equal(loadPreference("x", true), false);
    savePreference("x", true);
    assert.equal(loadPreference("x", false), true);
  } finally {
    Reflect.deleteProperty(globalThis, "localStorage");
  }
});
