// Compares natural worlds with trade (and grain relief) enabled and disabled for food deaths and shortages.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { isNationActive } from "../../src/sim/nation-active";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays);
const results = (["trade", "no-trade"] as const).map((mode) => {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ tradeEnabled: mode === "trade" }) } }));
  const info = console.info; console.info = () => undefined;
  let emptyNationDays = 0;
  try {
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      if (world.time.fastTick % 10 === 0) emptyNationDays += world.nations.filter((nation) => isNationActive(nation) && nation.food && nation.food.stock < 1).length * 10;
    }
  } finally { console.info = info; }
  const active = world.nations.filter(isNationActive);
  return { mode, activeNations: active.length, deaths: Math.round(active.reduce((sum, nation) => sum + (nation.food?.deaths ?? 0), 0)),
    emptyNationDays, aidDeliveries: world.diplomacy?.aidDeliveries ?? 0, tradeDeliveries: world.diplomacy?.tradeDeliveries ?? 0 };
});
console.log(JSON.stringify({ seed, days, results }));
