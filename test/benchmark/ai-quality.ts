// Measures how well the land AI plays: time-averaged front coverage, idle units and war results over several seeds.
import { createScenarioWorld } from "../scenarios/index";
import { summarizeWorld } from "../helpers/world-summary";
import { stepSimulationDay } from "../../src/sim/update";
import type { WorldState } from "../../src/sim/world-state";
import type { BenchmarkScenarioName } from "./types";

const args = process.argv.slice(2);
const scenario = (args.find((arg) => arg.startsWith("--scenario="))?.slice(11) ?? "active-war") as BenchmarkScenarioName;
const ticks = Number(args.find((arg) => arg.startsWith("--ticks="))?.slice(8) ?? 1500);
const seeds = (args.find((arg) => arg.startsWith("--seeds="))?.slice(8) ?? "11,22,33,44,55,66").split(",").map(Number);
const sampleEvery = 25;

interface QualitySample {
  coveragePercent: number;
  gapSegments: number;
  idleUnitShare: number;
}

/** Share of land units of nations at war that hold no movement target. */
function measureIdleUnitShare(world: WorldState): number {
  const atWar = new Set<string>();
  for (const war of world.wars) {
    atWar.add(war.nationAId);
    atWar.add(war.nationBId);
  }
  let units = 0;
  let idle = 0;
  for (const unit of world.units) {
    if (unit.domain !== "land" || !atWar.has(unit.nationId)) continue;
    units += 1;
    if (!unit.moveTargetId && !unit.moveToId) idle += 1;
  }
  return units === 0 ? 0 : idle / units;
}

function runSeed(seed: number): { samples: QualitySample[]; end: ReturnType<typeof summarizeWorld>; wallMs: number } {
  const originalInfo = console.info;
  console.info = () => undefined;
  const world = createScenarioWorld(scenario, {
    seed, width: 1_920, height: 1_080, speed: 1, mode: "throughput", frameDeltaMs: 16, quick: false, scenario,
    reserveEnabled: true, reorganizationEnabled: true, exploitationEnabled: true, pocketReductionEnabled: true,
  });
  const samples: QualitySample[] = [];
  const startedAt = performance.now();
  for (let tick = 1; tick <= ticks; tick += 1) {
    stepSimulationDay(world);
    if (tick % sampleEvery === 0) {
      const summary = summarizeWorld(world);
      if (summary.frontlineSegments > 0) {
        samples.push({
          coveragePercent: summary.frontlineCoveragePercent,
          gapSegments: summary.frontlineGapSegments,
          idleUnitShare: measureIdleUnitShare(world),
        });
      }
    }
  }
  const wallMs = performance.now() - startedAt;
  console.info = originalInfo;
  return { samples, end: summarizeWorld(world), wallMs };
}

const mean = (values: number[]): number => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
console.log(`scenario ${scenario}  ticks ${ticks}  seeds ${seeds.join(",")}`);
const all: QualitySample[] = [];
let totalWallMs = 0;
for (const seed of seeds) {
  const result = runSeed(seed);
  all.push(...result.samples);
  totalWallMs += result.wallMs;
  console.log(
    `seed ${seed}: coverage ${mean(result.samples.map((s) => s.coveragePercent)).toFixed(1)}%  gaps ${mean(result.samples.map((s) => s.gapSegments)).toFixed(1)}  ` +
      `idle ${(100 * mean(result.samples.map((s) => s.idleUnitShare))).toFixed(1)}%  occupations ${result.end.occupations}  active nations ${result.end.activeNations}  ` +
      `${(ticks / (result.wallMs / 1000)).toFixed(0)} ticks/s`,
  );
}
console.log(
  `ALL: coverage ${mean(all.map((s) => s.coveragePercent)).toFixed(1)}%  gaps ${mean(all.map((s) => s.gapSegments)).toFixed(1)}  ` +
    `idle ${(100 * mean(all.map((s) => s.idleUnitShare))).toFixed(1)}%  ${((ticks * seeds.length) / (totalWallMs / 1000)).toFixed(0)} ticks/s`,
);
