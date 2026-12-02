// Counts commerce headlines per kind over a long seeded run to tune how often they appear.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { COMMERCE_HEADLINE_KINDS } from "../../src/sim/commerce-headlines";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const seed = Number(process.argv[2] ?? 1), years = Number(process.argv[3] ?? 30), quick = process.argv[4] !== "full";
const settings = createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true, harvestWeatherEnabled: true });
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick, config: { systems: settings } }));
const seen = new Set<string>(), counts = new Map<string, number>();
for (let day = 1; day <= years * 365; day++) {
  withMutedSimulationLogs(() => stepSimulationDay(world));
  for (const e of world.events ?? []) {
    if (!e.headline) continue;
    const key = `${e.tick}|${e.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts.set(e.headline.kind, (counts.get(e.headline.kind) ?? 0) + 1);
  }
}
const nations = world.nations.length;
console.log(`seed ${seed} nations ${nations} years ${years}`);
for (const kind of COMMERCE_HEADLINE_KINDS) console.log(kind.padEnd(22), String(counts.get(kind) ?? 0).padStart(4), ((counts.get(kind) ?? 0) / years).toFixed(2), "/yr");
