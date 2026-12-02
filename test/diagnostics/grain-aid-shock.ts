// Compares trade on/off after an occupation shock removes part of a food-deficit nation's farmland.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { isNationActive } from "../../src/sim/nation-active";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays, rawShare] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays), share = Number(rawShare ?? 0.6);
const results = (["trade", "no-trade"] as const).map((mode) => {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ tradeEnabled: mode === "trade" }) } }));
  const info = console.info; console.info = () => undefined;
  try {
    while (world.time.fastTick < 200) stepSimulationDay(world);
    const food = (id: string) => world.nations.find((n) => n.id === id)!.food!;
    const pair = getAdjacentNationPairs(world).map(([x, y]) => food(x).harvest < food(x).demand ? [y, x] : food(y).harvest < food(y).demand ? [x, y] : null)
      .find((p) => p && food(p[0]).harvest >= food(p[0]).demand);
    if (!pair) throw new Error("No donor/recipient pair");
    const [donor, recipient] = pair;
    const owners = getOwnerByMesoId(world);
    const land = world.mesoRegions.filter((region) => region.type !== "sea" && owners.get(region.id) === recipient);
    for (const region of land.slice(0, Math.ceil(land.length * share))) world.occupation.mesoById.set(region.id, donor as never);
    world.occupation.version += 1;
    let emptyDays = 0;
    const rows: unknown[] = [];
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      if (world.time.fastTick % 10 === 0 && food(recipient).stock < 1) emptyDays += 10;
      if (world.time.fastTick % 200 === 0) rows.push({ day: world.time.fastTick, stock: Math.round(food(recipient).stock), harvest: Math.round(food(recipient).harvest), demand: Math.round(food(recipient).demand), deaths: Math.round(food(recipient).deaths) });
    }
    const active = world.nations.filter(isNationActive).length;
    return { mode, donor, recipient, active, emptyDays, deliveries: world.diplomacy?.tradeDeliveries ?? 0, rows };
  } finally { console.info = info; }
});
console.log(JSON.stringify({ seed, days, share, results }));
