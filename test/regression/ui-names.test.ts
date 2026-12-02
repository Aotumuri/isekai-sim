// Verifies that every simulation identifier shown in the UI has a localized name in both languages.
import assert from "node:assert/strict";
import test from "node:test";
import { setUiLanguage } from "../../src/app/i18n";
import { NAMED_IDENTIFIERS, getBranchName, getDoctrineName, getFamilyName, getResourceName, getTreatyName, getCampaignModeName, getCampaignReasonName } from "../../src/app/ui-names";
import { STRATEGIC_RESOURCES } from "../../src/data/strategic-resources";
import { EQUIPMENT_FAMILIES, RESEARCH_BRANCHES } from "../../src/sim/research";
import { TRADE_RESOURCES } from "../../src/sim/international-trade";

test("every simulation identifier shown in the UI is covered by ui-names", () => {
  for (const resource of [...STRATEGIC_RESOURCES, ...TRADE_RESOURCES]) assert.ok(NAMED_IDENTIFIERS.resources.includes(resource), `resource ${resource}`);
  for (const family of EQUIPMENT_FAMILIES) assert.ok(NAMED_IDENTIFIERS.families.includes(family), `family ${family}`);
  for (const branch of RESEARCH_BRANCHES) assert.ok(NAMED_IDENTIFIERS.branches.includes(branch), `branch ${branch}`);
});

test("localized names differ from the raw identifiers in Japanese", () => {
  setUiLanguage("ja");
  try {
    for (const id of NAMED_IDENTIFIERS.resources) assert.notEqual(getResourceName(id), id);
    for (const id of NAMED_IDENTIFIERS.families) assert.notEqual(getFamilyName(id), id);
    for (const id of NAMED_IDENTIFIERS.branches) assert.notEqual(getBranchName(id), id);
    for (const id of NAMED_IDENTIFIERS.doctrines) assert.notEqual(getDoctrineName(id), id);
    for (const id of NAMED_IDENTIFIERS.treaties) assert.notEqual(getTreatyName(id), id);
  } finally {
    setUiLanguage("en");
  }
});

test("war-campaign stances and reasons are localized", () => {
  setUiLanguage("ja");
  try {
    for (const mode of ["defend", "limited-offensive", "consolidate", "seek-peace"]) assert.notEqual(getCampaignModeName(mode), mode);
    for (const reason of ["capital-emergency", "food-runway", "cost-limit", "objectives-secured", "replacement-shortage", "national-force-deficit", "affordable-opportunity", "preserve-force",
      "war-membership-changed", "priority-opponent-changed", "agreement-availability-changed", "military-effort-changed",
      "expected-value:defend:a", "expected-value:limited-offensive:a", "expected-value:consolidate:a", "expected-value:seek-peace:a"]) {
      assert.notEqual(getCampaignReasonName(reason), reason);
    }
  } finally {
    setUiLanguage("en");
  }
});
