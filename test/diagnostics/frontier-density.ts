// Counts frontier and naval chronicle headlines per kind and per in-world year, to keep the feed from being flooded.
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { FRONTIER_CHRONICLE_KINDS } from "../../src/sim/frontier-chronicle";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed = "5", rawYears = "40", mode = "quick"] = process.argv.slice(2);
const settings = createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true, harvestWeatherEnabled: true, colonizationEnabled: true });
const world = withMutedSimulationLogs(() => createSeededWorld({ seed: Number(rawSeed), quick: mode === "quick", config: { systems: settings } }));
const chronicle = createChronicle();
observeChronicle(world, chronicle);
const counts = new Map<string, number>();
let total = 0;
let lastVersion = chronicle.version;
withMutedSimulationLogs(() => {
  for (let day = 0; day < Number(rawYears) * 365; day++) {
    stepSimulationDay(world);
    if (day % 5 !== 0) continue;
    observeChronicle(world, chronicle);
    const added = chronicle.version - lastVersion;
    lastVersion = chronicle.version;
    total += added;
    for (const entry of chronicle.entries.slice(Math.max(0, chronicle.entries.length - added))) if ((FRONTIER_CHRONICLE_KINDS as readonly string[]).includes(entry.kind)) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
  }
});
console.log(`seed ${rawSeed}: headlines ${total} in ${rawYears} years, frontier kinds`, Object.fromEntries([...counts].sort()));
