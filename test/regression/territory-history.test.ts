// Verifies the territory history observer used by the timelapse view.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { createTerritoryHistory, findNearestSnapshot, recordTerritoryHistory, tallySnapshot, TERRITORY_SAMPLE_INTERVAL, TERRITORY_SAMPLE_LIMIT } from "../../src/sim/territory-history";

test("snapshots respect the sampling interval and can be forced", () => {
  const world = createSocietyWorld();
  const history = createTerritoryHistory();
  assert.ok(recordTerritoryHistory(world, history));
  assert.equal(recordTerritoryHistory(world, history, true), false, "same tick is never recorded twice");
  world.time.fastTick += TERRITORY_SAMPLE_INTERVAL - 1;
  assert.equal(recordTerritoryHistory(world, history), false);
  assert.ok(recordTerritoryHistory(world, history, true));
  world.time.fastTick += TERRITORY_SAMPLE_INTERVAL;
  assert.ok(recordTerritoryHistory(world, history));
  assert.equal(history.snapshots.length, 3);
  assert.equal(history.version, 3);
});

test("a snapshot tallies the districts of every nation", () => {
  const world = createSocietyWorld();
  const history = createTerritoryHistory();
  recordTerritoryHistory(world, history);
  const tally = tallySnapshot(history, history.snapshots[0]!);
  assert.ok(tally.length > 0);
  const owned = world.macroRegions.reduce((sum, macro) => sum + macro.mesoRegionIds.length, 0);
  assert.equal(tally.reduce((sum, row) => sum + row.districts, 0), owned);
  assert.ok(tally.every((row, index) => index === 0 || tally[index - 1]!.districts >= row.districts));
});

test("the history stays bounded and covers the whole span", () => {
  const world = createSocietyWorld();
  const history = createTerritoryHistory();
  for (let index = 0; index < TERRITORY_SAMPLE_LIMIT + 40; index += 1) {
    recordTerritoryHistory(world, history);
    world.time.fastTick += TERRITORY_SAMPLE_INTERVAL;
  }
  assert.ok(history.snapshots.length <= TERRITORY_SAMPLE_LIMIT);
  assert.equal(history.snapshots[0]!.fastTick, 0);
  assert.equal(findNearestSnapshot(history, -5), 0);
  assert.equal(findNearestSnapshot(createTerritoryHistory(), 0), -1);
});
