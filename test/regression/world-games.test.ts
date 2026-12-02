// Verifies the world games: eight-year cadence, winner admiration and the chronicle headline.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { GAMES_ADMIRATION, GAMES_FELLOWSHIP, updateWorldGames } from "../../src/sim/world-games";
import { createSeededWorld } from "../helpers/seeded-world";

function atYear(world: ReturnType<typeof createSeededWorld>, year: number): void {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36;
}

test("the games run every eighth year and the winner gains admiration", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ diplomacyEnabled: true });
  world.wars.length = 0;
  const [a, b] = world.nations;
  const before = getRelation(world, a!.id, b!.id).opinion;
  for (let year = 1; year < 8; year++) { atYear(world, year); updateWorldGames(world); }
  assert.equal(world.lastGamesYear, undefined);
  atYear(world, 8);
  updateWorldGames(world);
  updateWorldGames(world);
  const events = (world.events ?? []).filter((event) => event.message.startsWith("World games: "));
  assert.equal(events.length, 1);
  const winnerId = events[0]!.nationIds![0]!;
  const gain = getRelation(world, a!.id, b!.id).opinion - before;
  assert.equal(gain, GAMES_FELLOWSHIP + (winnerId === a!.id || winnerId === b!.id ? GAMES_ADMIRATION : 0));
  atYear(world, 16);
  updateWorldGames(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("World games: ")).length, 2);
});
