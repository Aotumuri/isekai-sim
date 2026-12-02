// Verifies envoy incidents: yearly cadence, both outcomes and the effect on relations.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { updateEnvoyIncidents } from "../../src/sim/envoy-incidents";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import type { NationId } from "../../src/worldgen/nation";
import { createSeededWorld } from "../helpers/seeded-world";

test("envoy incidents eventually produce both apologies and scandals that move relations", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const seen = new Set<string>();
  for (let year = 1; year < 400 && seen.size < 2; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 18;
    const before = (world.events ?? []).length;
    const opinions = new Map<string, number>(world.nations.flatMap((a) => world.nations.map((b): [string, number] => [`${a.id}|${b.id}`, a.id === b.id ? 0 : getRelation(world, a.id, b.id).opinion])));
    updateEnvoyIncidents(world);
    const event = (world.events ?? []).slice(before).find((item) => /^Envoy (incident|scandal): /.test(item.message));
    if (!event) continue;
    seen.add(event.message.split(":")[0]!);
    const [envoy, host] = event.nationIds;
    const delta = getRelation(world, envoy as NationId, host as NationId).opinion - opinions.get(`${envoy!}|${host!}`)!;
    assert(event.message.startsWith("Envoy incident") ? delta > 0 : delta < 0);
  }
  assert.equal(seen.size, 2);
});
