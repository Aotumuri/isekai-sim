// Compares natural and all-restricted treatment worlds for grievance, unrest, and political fragmentation.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { isNationActive } from "../../src/sim/nation-active";
import { grievanceLevel } from "../../src/sim/identity-grievances";
import { IDENTITY_GROUP_IDS } from "../../src/sim/identity-policy";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";
import { observeWorldHistory } from "./world-history-observer";

const [mode, rawSeed, rawDays] = process.argv.slice(2);
if (mode !== "natural" && mode !== "restricted" && mode !== "famine" && mode !== "combined") throw new Error("Usage: fragmentation-control.ts natural|restricted|famine|combined SEED DAYS");
const seed = Number(rawSeed), days = Number(rawDays);
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({
  warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true }) } }));
const history = observeWorldHistory(world);
const startActive = world.nations.filter(isNationActive).length;
let peak = 0, overrides = 0;
const log = console.info;
console.info = history.observeLog;
try {
  while (world.time.fastTick < days) {
    stepSimulationDay(world);
    if (mode === "famine" || mode === "combined") {
      // Persistent shock: granaries are emptied every day.
      for (const nation of world.nations) if (nation.food) nation.food.stock = 0;
    }
    if (mode === "restricted" || mode === "combined") {
      // Re-impose after each day so reviews cannot soften the treatment.
      for (const nation of world.nations) {
        const gov = nation.identityGovernment;
        if (!gov) continue;
        for (const dim of ["ancestry", "culture", "faith"] as const) {
          for (const id of IDENTITY_GROUP_IDS[dim]) {
            if (id === gov.favored[dim]) continue;
            const treatments = gov.treatments[dim] as Record<string, string>;
            if (treatments[id] !== "restricted") { treatments[id] = "restricted"; overrides += 1; }
          }
        }
        gov.nextReviewAt = Number.MAX_SAFE_INTEGER;
      }
    }
    if (world.time.fastTick % 100 === 0) for (const value of world.identityGrievances?.values() ?? []) peak = Math.max(peak, grievanceLevel(value));
  }
} finally { console.info = log; }
console.log(JSON.stringify({ mode, seed, days, startActive, endActive: world.nations.filter(isNationActive).length,
  total: world.nations.length, peakGrievance: Number(peak.toFixed(4)), overrides, history: history.counts }));
