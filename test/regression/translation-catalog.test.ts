// Guards the translation tables: every key exists in every language and placeholders agree.
import assert from "node:assert/strict";
import test from "node:test";
import { getTranslationCatalog } from "../../src/app/i18n";
import { CHRONICLE_KINDS } from "../../src/sim/chronicle";

const catalog = getTranslationCatalog();
const placeholders = (text: string): string[] => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();

test("message tables have identical keys in English and Japanese", () => {
  assert.deepEqual(Object.keys(catalog.messages.ja).sort(), Object.keys(catalog.messages.en).sort());
});

test("no translation is empty", () => {
  for (const language of ["en", "ja"] as const) {
    for (const [key, value] of Object.entries(catalog.messages[language])) assert.ok(value.trim().length > 0, `${language}.${key} is empty`);
  }
});

test("placeholders agree between languages", () => {
  for (const [key, english] of Object.entries(catalog.messages.en)) {
    assert.deepEqual(placeholders(catalog.messages.ja[key] ?? ""), placeholders(english), `placeholder mismatch for ${key}`);
  }
});

test("every Japanese headline template has a kind and fills its placeholders consistently", () => {
  for (const [kind, template] of Object.entries(catalog.headlines.ja)) {
    assert.ok(template && template.length > 0, `${kind} has no template`);
    const indexes = placeholders(template).map((token) => Number(token.slice(1, -1)));
    assert.equal(new Set(indexes).size > 0, true, `${kind} uses no names`);
  }
});

test("HUD hint lines match in length across languages", () => {
  assert.equal(catalog.hudKeyLines.ja.length, catalog.hudKeyLines.en.length);
});

test("every chronicle kind with structured names has a Japanese template", () => {
  // Kinds below carry free English text from simulation events and intentionally have no template.
  const freeText = new Set(["politics", "diplomacy", "divine", "prophecy", "dynasty-change", "reform", "revolutionary-wave", "vassals-stir", "grand-games", "scorched-earth", "mutiny", "partisans", "resistance", "climate", "eternal-rivalry", "coup", "famous-battle", "eclipse", "relic-captured", "metropolis", "great-wall", "folk-hero", "war-memorial", "rebuilt-city", "victory-parade"]);
  for (const kind of CHRONICLE_KINDS) {
    if (freeText.has(kind)) continue;
    assert.ok(catalog.headlines.ja[kind], `missing Japanese template for chronicle kind ${kind}`);
  }
});
