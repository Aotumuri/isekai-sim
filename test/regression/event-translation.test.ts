// Verifies every event translation rule matches its own sample and localizes it.
import assert from "node:assert/strict";
import test from "node:test";
import { SIM_TEXT_JA } from "../../src/app/sim-text-ja";
import { EVENT_RULES, translateEventMessage } from "../../src/app/event-translation";

test("every rule translates its sample", () => {
  for (const rule of EVENT_RULES) {
    assert.ok(rule.pattern.test(rule.sample), `pattern does not match its sample: ${rule.sample}`);
    const ja = translateEventMessage("ja", rule.sample);
    assert.notEqual(ja, rule.sample, `sample not translated: ${rule.sample}`);
    assert.doesNotMatch(ja, /\$\d/, `unreplaced placeholder: ${rule.sample}`);
  }
});

test("english and unknown messages are returned unchanged", () => {
  assert.equal(translateEventMessage("en", "A founded B."), "A founded B.");
  assert.equal(translateEventMessage("ja", "Something unknown happened."), "Something unknown happened.");
});

test("fixed sentences translate to a different non-empty text", () => {
  for (const [english, japanese] of Object.entries(SIM_TEXT_JA)) {
    assert.ok(japanese.length > 0 && japanese !== english, english);
    assert.equal(translateEventMessage("ja", english), japanese);
  }
});
