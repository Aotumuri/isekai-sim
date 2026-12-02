// Measures how well the war-campaign stance and reason that the UI shows explain a nation's later outcome (#26).
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { getWarCampaign } from "../../src/sim/war-campaign/state";
import type { WorldState } from "../../src/sim/world-state";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";
import { getCampaignReasonName } from "../../src/app/ui-names";
import { worldSignature } from "./world-signature";

const [rawSeeds, rawDays] = process.argv.slice(2);
const seeds = (rawSeeds ?? "1,2,3,4,5,6,7,8").split(",").map(Number);
const days = Number(rawDays ?? 1080);

/** Classifies a campaign reason the way the drawer presents it: a translated cause, an expected-value cause, or a raw id. */
function classify(reason: string): "named" | "opportunity" | "raw-id" {
  if (reason.startsWith("expected-value:")) return "opportunity";
  return getCampaignReasonName(reason) === reason ? "raw-id" : "named";
}

function createWorld(seed: number): WorldState {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true,
    config: { systems: createSimulationSettings({ warCampaignEnabled: true }) } }));
  const used = new Set<string>();
  for (const [a, b] of getAdjacentNationPairs(world)) {
    if (used.has(a) || used.has(b)) continue;
    if (declareWar(world.wars, a, b, world.time.fastTick)) { used.add(a); used.add(b); }
  }
  return world;
}

/** Reads every observation surface the UI would read, without writing anything. */
function observeLikeUi(world: WorldState): void {
  for (const nation of world.nations) {
    const campaign = getWarCampaign(world, nation.id);
    if (campaign) void `${campaign.mode}:${classify(campaign.reason)}:${world.time.fastTick - campaign.adoptedAtTick}`;
  }
}

function run(seed: number, isObserved: boolean) {
  const world = createWorld(seed);
  const reasonCounts: Record<string, number> = {};
  const nationDays = { shown: 0, named: 0, opportunity: 0, rawId: 0 };
  const ageSum = { adopted: 0, evaluated: 0 };
  const everSeen = new Map<string, number>();
  const trail = new Map<string, { tick: number; mode: string; reason: string }[]>();
  let seenEvents = 0, pushed = 0, lastVersionEvents = 0;
  const outcomes: { nationId: string; outcome: string; goalReason: string; lastStances: string; stanceChanges: number }[] = [];
  const info = console.info; console.info = () => undefined;
  try {
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      if (isObserved) observeLikeUi(world);
      const state = world.warCampaigns;
      if (!state) continue;
      for (const campaign of state.byNationId.values()) {
        const kind = classify(campaign.basis ?? campaign.reason);
        nationDays.shown += 1;
        if (kind === "named") nationDays.named += 1; else if (kind === "opportunity") nationDays.opportunity += 1; else nationDays.rawId += 1;
        ageSum.adopted += world.time.fastTick - campaign.adoptedAtTick;
        ageSum.evaluated += world.time.fastTick - campaign.evaluatedAtTick;
      }
      // events is capped at 200 globally; track every distinct event once.
      for (const event of state.events) {
        const key = `${event.nationId}:${event.tick}:${event.revision}`;
        if (everSeen.has(key)) continue;
        everSeen.set(key, event.tick); pushed += 1;
        reasonCounts[event.reason.startsWith("expected-value:") ? "expected-value" : event.reason] = (reasonCounts[event.reason.startsWith("expected-value:") ? "expected-value" : event.reason] ?? 0) + 1;
        const list = trail.get(event.nationId) ?? [];
        list.push({ tick: event.tick, mode: event.mode, reason: event.reason }); trail.set(event.nationId, list);
      }
      seenEvents = state.events.length; lastVersionEvents = state.version;
      for (const goal of state.goalHistory) {
        if (outcomes.some((item) => item.nationId === goal.nationId && item.goalReason === goal.reason && item.lastStances.endsWith(`@${goal.endedAtTick}`))) continue;
        const stances = (trail.get(goal.nationId) ?? []).filter((item) => item.tick <= goal.endedAtTick);
        outcomes.push({ nationId: goal.nationId, outcome: goal.outcome, goalReason: goal.reason,
          lastStances: `${stances.slice(-3).map((item) => `${item.mode}/${item.reason.split(":")[0]}`).join(">")}@${goal.endedAtTick}`,
          stanceChanges: stances.length });
      }
    }
  } finally { console.info = info; }
  return { world, reasonCounts, nationDays, ageSum, pushed, retained: seenEvents, outcomes, trail, version: lastVersionEvents };
}

function summarize(seed: number, same: boolean, observed: ReturnType<typeof run>) {
  const { world: _world, trail: _trail, ...rest } = observed;
  return { seed, same, ...rest };
}
const rows: ReturnType<typeof summarize>[] = [];
let identical = 0;
for (const seed of seeds) {
  const observed = run(seed, true), plain = run(seed, false);
  const same = worldSignature(observed.world) === worldSignature(plain.world);
  if (same) identical += 1;
  rows.push(summarize(seed, same, observed));
}
const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
const total = sum((row) => row.nationDays.shown);
const reasons: Record<string, number> = {};
for (const row of rows) for (const [key, count] of Object.entries(row.reasonCounts)) reasons[key] = (reasons[key] ?? 0) + count;
const outcomeTable: Record<string, number> = {};
for (const row of rows) for (const item of row.outcomes) {
  const key = `${item.outcome}|${item.goalReason}|last=${item.lastStances.split("@")[0].split(">").pop() ?? "none"}`;
  outcomeTable[key] = (outcomeTable[key] ?? 0) + 1;
}
console.log(JSON.stringify({
  seeds, days, signatureIdentical: `${identical}/${seeds.length}`,
  nationDays: total,
  shareNamed: Number((sum((row) => row.nationDays.named) / total).toFixed(3)),
  shareExpectedValue: Number((sum((row) => row.nationDays.opportunity) / total).toFixed(3)),
  shareRawId: Number((sum((row) => row.nationDays.rawId) / total).toFixed(3)),
  meanDaysSinceAdopted: Number((sum((row) => row.ageSum.adopted) / total).toFixed(1)),
  meanDaysSinceEvaluated: Number((sum((row) => row.ageSum.evaluated) / total).toFixed(2)),
  stanceEvents: sum((row) => row.pushed),
  reasons,
  warsWithOutcome: sum((row) => row.outcomes.length),
  meanStanceChangesPerOutcome: Number((sum((row) => row.outcomes.reduce((s, o) => s + o.stanceChanges, 0)) / Math.max(1, sum((row) => row.outcomes.length))).toFixed(2)),
  outcomeTable,
  perSeed: rows.map((row) => ({ seed: row.seed, same: row.same, nationDays: row.nationDays.shown, events: row.pushed, outcomes: row.outcomes.length })),
}, null, 1));
