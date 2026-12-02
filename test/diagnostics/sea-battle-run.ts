// Counts naval units and sea battles in a colonization-enabled world to check that fleet actions occur at normal scale.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { getMesoById } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed = "695919685365", rawYears = "12", mode = "full"] = process.argv.slice(2);
const settings = createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true, harvestWeatherEnabled: true, colonizationEnabled: true });
const world = withMutedSimulationLogs(() => createSeededWorld({ seed: Number(rawSeed), quick: mode === "quick", config: { systems: settings } }));
const seen = new Map<string, number>();
let maxShips = 0;
withMutedSimulationLogs(() => {
  for (let day = 0; day < Number(rawYears) * 365; day++) {
    stepSimulationDay(world);
    maxShips = Math.max(maxShips, world.units.filter((unit) => unit.domain === "naval" && unit.type === "CombatShip").length);
    for (const battle of world.battles) if (getMesoById(world).get(battle.mesoId)?.type === "sea") seen.set(battle.id + battle.mesoId + battle.startedAtFastTick, Math.max(seen.get(battle.id + battle.mesoId + battle.startedAtFastTick) ?? 0, battle.attackerManpowerLoss + battle.defenderManpowerLoss));
  }
});
console.log("max combat ships", maxShips, "sea battles", seen.size, "losses", [...seen.values()].sort((a, b) => b - a).slice(0, 10).join(","));
console.log((world.events ?? []).filter((event) => /Sea battle/.test(event.message)).map((event) => event.message).join("\n"));
