// Measures CPU, heap, and signature of a many-nation world after seeding simultaneous wars between disjoint neighbors.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";
import { worldSignature } from "./world-signature";

const [rawSeed, rawPairs, rawDays] = process.argv.slice(2);
const seed = Number(rawSeed), pairCount = Number(rawPairs), days = Number(rawDays);
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: false, config: {
  systems: createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true }),
  nationTargetMacroRegionsPerNation: 1, nationMacroRegionSizeRange: { min: 7, max: 11 } } }));
const used = new Set<string>();
let declared = 0;
for (const [a, b] of getAdjacentNationPairs(world)) {
  if (declared >= pairCount) break;
  if (used.has(a) || used.has(b)) continue;
  if (declareWar(world.wars, a, b, world.time.fastTick)) { used.add(a); used.add(b); declared += 1; }
}
const timings: Record<string, number> = {};
world.instrumentation = { recordDuration(name, ms) { timings[name] = (timings[name] ?? 0) + ms; }, incrementCounter() {} };
const cpu = process.cpuUsage(), start = performance.now(), info = console.info;
console.info = () => undefined;
const samples: unknown[] = [];
const daily: [number, number][] = [];
let previousCampaignMs = 0;
try {
  while (world.time.fastTick < days) {
    stepSimulationDay(world);
    const campaignMs = timings["warCampaign.evaluation"] ?? 0;
    if (campaignMs - previousCampaignMs > 250) daily.push([world.time.fastTick, Math.round(campaignMs - previousCampaignMs)]);
    previousCampaignMs = campaignMs;
    if (world.time.fastTick % 90 === 0) {
      global.gc?.();
      const top = Object.entries(timings).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, ms]) => `${name}=${Math.round(ms)}ms`);
      for (const key of Object.keys(timings)) delete timings[key];
      previousCampaignMs = 0;
      samples.push({ top, day: world.time.fastTick, wars: world.wars.length, units: world.units.length, heapMiB: Math.round(process.memoryUsage().heapUsed / 2 ** 20), cpuS: Number((process.cpuUsage(cpu).user / 1e6).toFixed(1)) });
    }
  }
} finally { console.info = info; }
console.log(JSON.stringify({ seed, declared, days, wallS: Number(((performance.now() - start) / 1000).toFixed(1)), peakRssMiB: Math.round(process.resourceUsage().maxRSS / 1024), samples, slowCampaignDays: daily, signature: worldSignature(world) }));
