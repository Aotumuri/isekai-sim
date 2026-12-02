// Runs a realistic full-game simulation (default settings, all systems on) and reports tick cost over time.
import { createWorld } from "../../src/sim/create-world";
import { createDefaultWorldConfig } from "../../src/data/world-config";
import { stepSimulationDay } from "../../src/sim/update";

const args = process.argv.slice(2);
const preset = (args.find((arg) => !arg.startsWith("--") && Number.isNaN(Number(arg))) ?? "world-map") as "world-map" | "japan-scale";
const ticks = Number(args.find((arg) => !Number.isNaN(Number(arg))) ?? 4000);
const seed = Number(args.find((arg) => arg.startsWith("--seed="))?.slice(7) ?? 12345);
const reportEvery = 500;

const config = createDefaultWorldConfig(preset);
config.seed = seed;
const originalLog = console.log;
// Battle logs would drown the report.
console.log = console.info = console.debug = () => undefined;
const world = createWorld(config);
const startedAt = performance.now();
let windowStartedAt = startedAt;
const rows: string[] = [];
const warStartTick = new Map<string, number>();
const warDurations: number[] = [];
for (let tick = 1; tick <= ticks; tick += 1) {
  stepSimulationDay(world);
  const openKeys = new Set(world.wars.map((war) => `${war.nationAId}|${war.nationBId}`));
  for (const key of openKeys) if (!warStartTick.has(key)) warStartTick.set(key, tick);
  for (const [key, startedTick] of warStartTick) {
    if (openKeys.has(key)) continue;
    warDurations.push(tick - startedTick);
    warStartTick.delete(key);
  }
  if (tick % reportEvery === 0) {
    const now = performance.now();
    rows.push(
      `tick ${String(tick).padStart(6)}  ${((now - windowStartedAt) / reportEvery).toFixed(2).padStart(7)} ms/tick  ` +
        `units ${String(world.units.length).padStart(5)}  wars ${world.wars.length}  nations ${world.nations.filter((n) => n.macroRegionIds.length > 0).length}`,
    );
    windowStartedAt = now;
  }
}
console.log = originalLog;
console.log(`Preset: ${preset}  seed: ${seed}  ticks: ${ticks}`);
for (const row of rows) console.log(row);
const sortedDurations = [...warDurations].sort((a, b) => a - b);
console.log(
  `wars: ended ${warDurations.length}  still open ${warStartTick.size}  mean length ${(warDurations.reduce((a, b) => a + b, 0) / Math.max(1, warDurations.length)).toFixed(0)}  median ${sortedDurations[sortedDurations.length >> 1] ?? 0}`,
);
console.log(`average ${((performance.now() - startedAt) / ticks).toFixed(2)} ms/tick`);
