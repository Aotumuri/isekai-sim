// Verifies peak territory: the largest holding of a nation is remembered and ghosted once it has shrunk well below it.
import assert from "node:assert/strict";
import test from "node:test";
import { PEAK_GHOST_SHARE, PEAK_MIN_DISTRICTS, getLostPeakDistricts, updatePeakTerritory } from "../../src/sim/peak-territory";
import { getOverlayOffClass, isOverlayOn, OVERLAYS } from "../../src/render/overlay-flags";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a nation's peak territory is remembered and ghosted once it has shrunk", () => {
  const world = createSeededWorld({ quick: true });
  const owners = getOwnerByMesoId(world);
  const nation = world.nations.find((item) => [...owners.values()].filter((id) => id === item.id).length >= PEAK_MIN_DISTRICTS)!;
  world.time.slowTick = 36;
  world.time.fastTick = 400;
  updatePeakTerritory(world);
  const peak = world.peakTerritory!.get(nation.id)!;
  assert(peak.districts.length >= PEAK_MIN_DISTRICTS);
  assert.deepEqual(getLostPeakDistricts(world, nation.id), [], "nothing is lost near the peak");
  // The nation loses most of its land to a neighbour.
  const other = world.nations.find((item) => item.id !== nation.id)!;
  const lose = Math.ceil(peak.districts.length * (1 - PEAK_GHOST_SHARE)) + 1;
  for (const id of peak.districts.slice(0, lose)) owners.set(id, other.id);
  const lost = getLostPeakDistricts(world, nation.id);
  assert.equal(lost.length, lose);
});

test("overlays are on unless their body class is present", () => {
  for (const overlay of OVERLAYS) {
    assert.match(getOverlayOffClass(overlay), /^overlay-.+-off$/);
    assert.equal(isOverlayOn(overlay), true);
  }
});
