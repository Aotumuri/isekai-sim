// Compares forced-war outcomes when every theater commander is forced to one launch preference versus the natural mix.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import type { TheaterCommander } from "../../src/sim/theater-command";
import type { WorldState } from "../../src/sim/world-state";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";
import { createCampaignBaselineObserver } from "../benchmark/campaign-baseline-observer";

type Arm = "natural" | TheaterCommander["preference"];
const [rawSeeds, rawDays] = process.argv.slice(2);
const seeds = (rawSeeds ?? "1,2,3").split(",").map(Number);
const days = Number(rawDays ?? 720);
/** Pass `natural` as the third argument to let wars arise on their own instead of forcing them. */
const isNaturalWars = process.argv[4] === "natural";

/** Appoints commanders exactly like decideTheaterLaunch does, but with the arm's preference. */
function forcePreference(world: WorldState, arm: Arm): void {
  if (arm === "natural") return;
  for (const nation of world.nations) {
    const ideologyId = nation.politics?.governingIdeologyId ?? nation.ideologyId;
    const current = nation.theaterCommander;
    if (current && current.appointingIdeologyId === ideologyId) { nation.theaterCommander = { ...current, preference: arm }; continue; }
    const appointment = (current?.appointment ?? 0) + 1;
    const id = `${nation.id}:theater:${appointment}`;
    nation.theaterCommander = { id, appointment, appointedAtTick: world.time.fastTick, appointingIdeologyId: ideologyId, preference: arm };
  }
}

function runArm(seed: number, arm: Arm) {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true,
    config: { systems: createSimulationSettings({ warCampaignEnabled: true }) } }));
  const used = new Set<string>();
  for (const [a, b] of isNaturalWars ? [] : getAdjacentNationPairs(world)) {
    if (used.has(a) || used.has(b)) continue;
    if (declareWar(world.wars, a, b, world.time.fastTick)) { used.add(a); used.add(b); }
  }
  const observer = createCampaignBaselineObserver();
  const info = console.info; console.info = () => undefined;
  try {
    while (world.time.fastTick < days) {
      forcePreference(world, arm);
      stepSimulationDay(world);
      observer.observe(world);
    }
  } finally { console.info = info; }
  const result = observer.result();
  const decisions = result.decisions as { preference: string; outcome: string }[];
  const wars = result.wars;
  return {
    seed, arm, decisions: decisions.length,
    waits: decisions.filter((item) => item.outcome === "wait-for-assembly").length,
    deliberate: decisions.filter((item) => item.preference === "deliberate").length,
    wars: wars.length,
    casualties: wars.reduce((sum, war) => sum + war.casualties, 0),
    survived: wars.filter((war) => war.survived).length,
    netRegions: wars.reduce((sum, war) => sum + war.netOwnedRegions, 0),
    objectiveHeld: wars.filter((war) => war.objectiveHeld).length,
    endReasons: result.operationEndReasons,
    territoryVersion: world.territoryVersion,
  };
}

const rows = seeds.flatMap((seed) => (["natural", "deliberate", "prompt"] as Arm[]).map((arm) => runArm(seed, arm)));
console.log(JSON.stringify({ days, rows }, null, 1));
