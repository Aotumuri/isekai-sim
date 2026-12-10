// Verifies the all-time record book used by the records panel.
import assert from "node:assert/strict";
import test from "node:test";
import { createFixedSocietyWorld } from "../helpers/fixed-society-world";
import { createSocietyWorld } from "../helpers/society-world";
import { getRelation } from "../../src/sim/diplomacy";
import { declareWar } from "../../src/sim/war-state";
import { emptyResearchLevels, getResearchPortfolio, getResearchState } from "../../src/sim/research";
import { getWarNegotiationState, whitePeaceTerms } from "../../src/sim/war-negotiations";
import { createRecordBook, observeRecords } from "../../src/sim/records";

test("records the greatest power and most nations on the first observation", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  assert.equal(observeRecords(world, book), true);
  assert.ok(book.greatestPower && book.greatestPower.share > 0 && book.greatestPower.share <= 1);
  assert.ok(book.mostNations && book.mostNations.count >= 2);
  assert.equal(book.warsDeclared, 0);
});

test("tracks the longest war and marks it finished once the war ends", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  observeRecords(world, book);
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  world.time.fastTick += 40;
  observeRecords(world, book);
  assert.equal(book.warsDeclared, 1);
  assert.equal(book.longestWar?.days, 40);
  assert.equal(book.longestWar?.ongoing, true);
  world.wars.length = 0;
  observeRecords(world, book);
  assert.equal(book.longestWar?.ongoing, false);
  assert.equal(book.longestWar?.days, 40);
});

test("tracks the longest world-wide peace and ends it when a war starts", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  observeRecords(world, book);
  world.time.fastTick += 30;
  observeRecords(world, book);
  assert.deepEqual(book.longestPeace, { days: 30, ongoing: true });
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  observeRecords(world, book);
  assert.deepEqual(book.longestPeace, { days: 30, ongoing: false });
});

test("records the highest national research total", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  const nation = world.nations[0]!;
  getResearchState(world).byNationId.set(nation.id, { ...getResearchPortfolio(world, nation.id), levels: { ...emptyResearchLevels(), firepower: 4 } });
  observeRecords(world, book);
  assert.equal(book.topResearch?.total, 4);
  assert.equal(book.topResearch?.nationId, nation.id);
});

test("names the oldest standing nation and drops it when it falls", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  observeRecords(world, book);
  world.time.fastTick += 100;
  observeRecords(world, book);
  const first = book.oldestNation!;
  assert.ok(first.days > 0);
  world.nations.find((nation) => nation.id === first.nationId)!.macroRegionIds = [];
  observeRecords(world, book);
  assert.notEqual(book.oldestNation?.nationId, first.nationId);
});

test("records the most wars fought at once", () => {
  const world = createFixedSocietyWorld();
  const book = createRecordBook();
  const [a, b, c] = world.nations;
  observeRecords(world, book);
  assert.equal(book.mostWars, null);
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  declareWar(world.wars, a!.id, c!.id, world.time.fastTick);
  observeRecords(world, book);
  assert.equal((book as { mostWars: { count: number } | null }).mostWars?.count, 2);
  world.wars.length = 0;
  observeRecords(world, book);
  assert.equal((book as { mostWars: { count: number } | null }).mostWars?.count, 2);
});

test("records the longest alliance and marks it finished when the treaty ends", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  const [a, b] = world.nations;
  const relation = getRelation(world, a!.id, b!.id);
  relation.treaties.push({ type: "alliance", expiresAtSlowTick: world.time.slowTick + 100_000 });
  observeRecords(world, book);
  world.time.fastTick += 50;
  observeRecords(world, book);
  assert.equal(book.longestAlliance?.days, 50);
  assert.equal(book.longestAlliance?.ongoing, true);
  relation.treaties.length = 0;
  observeRecords(world, book);
  assert.equal(book.longestAlliance?.days, 50);
  assert.equal((book as { longestAlliance: { ongoing: boolean } | null }).longestAlliance?.ongoing, false);
});

test("records the nation with the most active treaties", () => {
  const world = createFixedSocietyWorld();
  const book = createRecordBook();
  const [a, b, c] = world.nations;
  getRelation(world, a!.id, b!.id).treaties.push({ type: "trade", expiresAtSlowTick: world.time.slowTick + 1000 });
  getRelation(world, a!.id, c!.id).treaties.push({ type: "non-aggression", expiresAtSlowTick: world.time.slowTick + 1000 });
  observeRecords(world, book);
  assert.equal(book.mostTreaties?.nationId, a!.id);
  assert.equal(book.mostTreaties?.count, 2);
});

test("records the largest territorial transfer made by a negotiated peace", () => {
  const world = createFixedSocietyWorld();
  const book = createRecordBook();
  const [a, b] = world.nations;
  const regions = world.mesoRegions.slice(0, 3).map((region) => region.id);
  const settlements = getWarNegotiationState(world).settlements;
  settlements.push({ a: b!.id, b: a!.id, proposerId: a!.id, atSlowTick: 1, terms: { ...whitePeaceTerms(), demandedRegionIds: regions } });
  settlements.push({ a: b!.id, b: a!.id, proposerId: a!.id, atSlowTick: 2, terms: { ...whitePeaceTerms(), demandedRegionIds: regions.slice(0, 1) } });
  observeRecords(world, book);
  assert.equal(book.biggestSpoils?.districts, 3);
});

test("names the pair of nations that has fought the most wars against each other", () => {
  const world = createSocietyWorld();
  const book = createRecordBook();
  observeRecords(world, book);
  const [a, b] = world.nations;
  for (let round = 0; round < 2; round++) {
    declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
    observeRecords(world, book);
    world.wars.length = 0;
    observeRecords(world, book);
    world.time.fastTick += 10;
  }
  assert.equal(book.bitterestRivalry?.count, 2);
});

test("records the nation holding the most relics", async () => {
  const { captureRelics, getHeldRelics } = await import("../../src/sim/relics");
  const world = createSocietyWorld();
  const book = createRecordBook();
  const [a, b] = world.nations;
  for (const nation of world.nations) if (nation.id !== a!.id) captureRelics(world, nation.id, a!.id);
  observeRecords(world, book);
  assert.equal(book.mostRelics?.nationId, a!.id);
  assert.equal(book.mostRelics?.count, getHeldRelics(world, a!.id).length);
  assert.ok(b);
});
