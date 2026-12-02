// Runs a colonization-enabled world for a number of in-world years and prints frontier, colony and naval summaries.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { getFrontierLands } from "../../src/sim/frontier";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed = "822748319788", rawYears = "20", mode = "quick"] = process.argv.slice(2);
const settings = createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true, harvestWeatherEnabled: true, colonizationEnabled: true });
const world = withMutedSimulationLogs(() => createSeededWorld({ seed: Number(rawSeed), quick: mode === "quick", config: { systems: settings } }));
console.log("nations", world.nations.length, "frontier", getFrontierLands(world).map((land) => `${land.name}(${land.regionIds.length})`).join(", "));
const days = Number(rawYears) * 365;
const started = Date.now();
const seen = new Set<string>();
const log: string[] = [];
withMutedSimulationLogs(() => {
  for (let day = 0; day < days; day++) {
    stepSimulationDay(world);
    for (const event of world.events ?? []) {
      const key = `${event.tick}|${event.message}`;
      if (!seen.has(key) && /discovered|expedition|colon|pirate|naval|haven|fleet|sea battle|free port/i.test(event.message)) log.push(`d${event.tick} ${event.message}`);
      seen.add(key);
    }
  }
});
console.log("elapsed ms", Date.now() - started, "active nations", world.nations.filter((nation) => nation.macroRegionIds.length).length);
console.log(log.join("\n"));
