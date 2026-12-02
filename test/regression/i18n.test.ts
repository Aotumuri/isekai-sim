import assert from "node:assert/strict";
import test from "node:test";
import { detectUiLanguage, translateMessage } from "../../src/app/i18n";

test("Japanese browser tags select Japanese and everything else English", () => {
  assert.equal(detectUiLanguage("ja-JP"), "ja");
  assert.equal(detectUiLanguage("en-US"), "en");
  assert.equal(detectUiLanguage(undefined), "en");
});

test("both languages define every label", () => {
  assert.notEqual(translateMessage("ja", "chronicleTitle"), translateMessage("en", "chronicleTitle"));
  assert.equal(translateMessage("en", "rankingTitle"), "Largest Nations");
});
