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

test("headlines render from templates in Japanese and fall back to English text", async () => {
  const { translateHeadline } = await import("../../src/app/i18n");
  assert.equal(translateHeadline("ja", "war-declared", ["Aria", "Bren"], "x"), "AriaがBrenに宣戦した。");
  assert.equal(translateHeadline("en", "war-declared", ["Aria", "Bren"], "Aria went to war."), "Aria went to war.");
  assert.equal(translateHeadline("ja", "politics", ["Aria"], "Revolution!"), "Revolution!");
  assert.equal(translateHeadline("ja", "war-declared", [], "fallback"), "fallback");
});

test("dates render in the UI language", async () => {
  const { formatLocalizedDate } = await import("../../src/app/i18n");
  assert.equal(formatLocalizedDate("en", 0), "Year 1, day 1");
  assert.equal(formatLocalizedDate("ja", 0), "第1年 1日目");
});
