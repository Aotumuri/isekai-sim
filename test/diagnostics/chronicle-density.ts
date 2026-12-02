// Counts chronicle headlines per kind and the longest quiet gap in natural worlds.
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays);
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true }) } }));
const chronicle = createChronicle();
const info = console.info; console.info = () => undefined;
let lastTick = 0, longestGap = 0;
try {
  observeChronicle(world, chronicle);
  while (world.time.fastTick < days) {
    const before = chronicle.version;
    stepSimulationDay(world);
    observeChronicle(world, chronicle);
    if (chronicle.version !== before) { longestGap = Math.max(longestGap, world.time.fastTick - lastTick); lastTick = world.time.fastTick; }
  }
} finally { console.info = info; }
longestGap = Math.max(longestGap, days - lastTick);
const counts: Record<string, number> = {};
for (const entry of chronicle.entries) counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
console.log(JSON.stringify({ seed, days, headlines: chronicle.version, perYear: Number((chronicle.version / (days / 365)).toFixed(2)), longestQuietGapDays: longestGap, counts }));
