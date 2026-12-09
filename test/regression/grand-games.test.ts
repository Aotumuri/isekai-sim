// Verifies the Grand Games: held only in due years, hosted by a peaceful nation, warming ties with friendly guests.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { GAMES_INTERVAL_YEARS, GAMES_MIN_OPINION, GAMES_OPINION, GAMES_YEAR_OFFSET, updateGrandGames } from "../../src/sim/grand-games";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("the Grand Games gather friendly guests only in due years", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [rich, friend] = [world.nations[0]!, world.nations[1]!];
  rich.treasury!.balance = 10_000;
  const relation = getRelation(world, rich.id, friend.id);
  relation.opinion = GAMES_MIN_OPINION + 20;
  const opinion = relation.opinion;
  world.time.slowTick = 5;
  world.time.fastTick = (GAMES_INTERVAL_YEARS + GAMES_YEAR_OFFSET + 1) * 365;
  updateGrandGames(world);
  assert.equal(world.gamesCount, undefined, "an off year holds no Games");
  world.time.fastTick = (GAMES_INTERVAL_YEARS + GAMES_YEAR_OFFSET) * 365;
  updateGrandGames(world);
  assert.equal(world.gamesCount, 1);
  assert.equal(relation.opinion, opinion + GAMES_OPINION);
  assert((world.events ?? []).some((event) => event.message.startsWith("Grand Games: ")));
  updateGrandGames(world);
  assert.equal(world.gamesCount, 1, "the Games are held once per due year");
});
