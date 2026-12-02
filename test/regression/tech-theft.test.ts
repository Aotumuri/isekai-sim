import assert from "node:assert/strict";
import test from "node:test";
import { declareWar } from "../../src/sim/war-state";
import { getResearchPortfolio } from "../../src/sim/research";
import { THEFT_INTERVAL_SLOW_TICKS, updateTechTheft } from "../../src/sim/tech-theft";
import { identityHash } from "../../src/sim/nation-identity";
import { createSocietyWorld } from "../helpers/society-world";

test("the weaker side of a war eventually steals designs from its enemy", () => {
  const world = createSocietyWorld();
  world.settings!.researchEnabled = true;
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  getResearchPortfolio(world, b!.id).levels.firepower = 5;
  const thief = getResearchPortfolio(world, a!.id);
  const events: string[] = [];
  for (let cycle = 0; cycle < 40; cycle++) {
    world.time.slowTick = identityHash(`${a!.id}:theft`) % THEFT_INTERVAL_SLOW_TICKS + cycle * THEFT_INTERVAL_SLOW_TICKS;
    const before = world.events?.length ?? 0;
    updateTechTheft(world);
    events.push(...(world.events ?? []).slice(before).map((event) => event.message));
  }
  assert.ok(events.some((message) => /^Espionage: .+ stole firepower designs from /.test(message)));
  assert.ok(thief.progress.firepower > 0 || thief.levels.firepower > 0);
});

test("a nation with nothing to steal never spies", () => {
  const world = createSocietyWorld();
  world.settings!.researchEnabled = true;
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  world.time.slowTick = identityHash(`${a!.id}:theft`) % THEFT_INTERVAL_SLOW_TICKS;
  updateTechTheft(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Espionage")).length, 0);
});
