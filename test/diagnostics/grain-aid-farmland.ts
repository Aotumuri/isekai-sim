// Compares trade on/off after the farmland of a food-deficit nation is blighted, to isolate what trade and grain aid add.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { isNationActive } from "../../src/sim/nation-active";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays, rawFactor] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays), factor = Number(rawFactor ?? 0.3);
const results = (["trade", "no-trade"] as const).map((mode) => {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ tradeEnabled: mode === "trade" }) } }));
  const info = console.info; console.info = () => undefined;
  try {
    while (world.time.fastTick < 200) stepSimulationDay(world);
    const food = (id: string) => world.nations.find((n) => n.id === id)!.food!;
    // The blighted nation is the one with the smallest harvest/demand ratio that touches a nation with a surplus.
    const pairs = getAdjacentNationPairs(world).flatMap(([x, y]) => [[x, y], [y, x]] as const)
      .filter(([donor, recipient]) => food(donor).harvest >= food(donor).demand && food(recipient).harvest > 0)
      .sort((a, b) => food(a[1]).harvest / food(a[1]).demand - food(b[1]).harvest / food(b[1]).demand);
    const pair = pairs[0];
    if (!pair) return { mode, error: "no donor/recipient pair" };
    const [donor, recipient] = pair;
    const owners = getOwnerByMesoId(world);
    for (const region of world.mesoRegions) {
      const land = world.agriculturalLand?.get(region.id);
      if (land && owners.get(region.id) === recipient) land.harvest *= factor;
    }
    let emptyDays = 0, minStock = Infinity;
    const rows: unknown[] = [];
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      const stock = food(recipient).stock;
      minStock = Math.min(minStock, stock);
      if (world.time.fastTick % 10 === 0 && stock < 1) emptyDays += 10;
      if (world.time.fastTick % 200 === 0) rows.push({ day: world.time.fastTick, stock: Math.round(stock), harvest: Math.round(food(recipient).harvest), demand: Math.round(food(recipient).demand), deaths: Math.round(food(recipient).deaths) });
    }
    const active = world.nations.filter(isNationActive).length;
    return { mode, donor, recipient, active, emptyDays, minStock: Math.round(minStock), deaths: Math.round(food(recipient).deaths),
      tradeDeliveries: world.diplomacy?.tradeDeliveries ?? 0, aidDeliveries: world.diplomacy?.aidDeliveries ?? 0, rows };
  } finally { console.info = info; }
});
console.log(JSON.stringify({ seed, days, factor, results }));
