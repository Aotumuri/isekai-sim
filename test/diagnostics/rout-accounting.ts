// Reports defeated-formation manpower accounting after forced wars in a small world.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { isNationActive } from "../../src/sim/nation-active";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays);
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ warCampaignEnabled: true, defeatedFormationsEnabled: true }) } }));
const used = new Set<string>();
for (const [a, b] of getAdjacentNationPairs(world)) {
  if (used.has(a) || used.has(b)) continue;
  if (declareWar(world.wars, a, b, world.time.fastTick)) { used.add(a); used.add(b); }
}
const displacements: unknown[] = [];
const events = world.events ??= [];
const originalPush = events.push.bind(events);
events.push = (...items) => {
  for (const item of items) if (item.message.includes("without a surviving government")) {
    const home = world.nations.find((nation) => nation.id === item.nationIds[1]);
    displacements.push({ day: world.time.fastTick, home: item.nationIds[1], homeActive: home ? isNationActive(home) : null, homeExiled: world.exileGovernments?.byNationId.get(item.nationIds[1] as never)?.status ?? null });
  }
  return originalPush(...items);
};
const info = console.info; console.info = () => undefined;
const rows: unknown[] = [];
try {
  while (world.time.fastTick < days) {
    stepSimulationDay(world);
    if (world.time.fastTick % 180 === 0) {
      const state = world.defeatedFormations;
      const heldPrisoners = [...(state?.prisoners.values() ?? [])].length;
      rows.push({ day: world.time.fastTick, wars: world.wars.length, withdrawals: state?.withdrawals.size ?? 0, heldPrisonerGroups: heldPrisoners,
        recovered: Math.round(state?.recoveredManpower ?? 0), captured: Math.round(state?.capturedManpower ?? 0), missing: Math.round(state?.missingManpower ?? 0),
        repatriated: Math.round(state?.repatriatedManpower ?? 0), displaced: Math.round(state?.displacedManpower ?? 0) });
    }
  }
} finally { console.info = info; }
console.log(JSON.stringify({ seed, displacements, rows }));
