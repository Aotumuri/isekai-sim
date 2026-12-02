// Traces why a blighted food-deficit nation does or does not receive grain: exporters, relations, treaties, routes and cash at each review.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { relationKey, hasTreaty } from "../../src/sim/diplomacy";
import { findTradeRoute, hasTradeAgreement, resourceReserve } from "../../src/sim/international-trade";
import { isNationActive } from "../../src/sim/nation-active";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays, rawFactor, rawEvery] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays), factor = Number(rawFactor ?? 0.05), every = Number(rawEvery ?? 200);
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ tradeEnabled: true }) } }));
const info = console.info; console.info = () => undefined;
try {
  while (world.time.fastTick < 200) stepSimulationDay(world);
  const food = (id: string) => world.nations.find((n) => n.id === id)!.food!;
  const pair = getAdjacentNationPairs(world).flatMap(([x, y]) => [[x, y], [y, x]] as const)
    .filter(([donor, recipient]) => food(donor).harvest >= food(donor).demand && food(recipient).harvest > 0)
    .sort((a, b) => food(a[1]).harvest / food(a[1]).demand - food(b[1]).harvest / food(b[1]).demand)[0]!;
  const recipient = pair[1];
  const owners = getOwnerByMesoId(world);
  for (const region of world.mesoRegions) {
    const land = world.agriculturalLand?.get(region.id);
    if (land && owners.get(region.id) === recipient) land.harvest *= factor;
  }
  const buyer = world.nations.find((n) => n.id === recipient)!;
  const lines: string[] = [];
  while (world.time.fastTick < days) {
    stepSimulationDay(world);
    if (world.time.fastTick % every !== 0) continue;
    const f = buyer.food!;
    const exporters = world.nations.filter((n) => n.id !== recipient && isNationActive(n) && n.food && n.food.stock - Math.max(n.food.demand * 5, resourceReserve(n, "food")) >= 1 &&
      n.food.harvest + (n.food.levy ?? 0) >= n.food.demand);
    lines.push(JSON.stringify({ day: world.time.fastTick, stock: Math.round(f.stock), demand: Math.round(f.demand), harvest: Math.round(f.harvest), cash: Math.round(buyer.treasury?.balance ?? -1),
      isBuyer: f.stock < f.demand * 5 && f.harvest < f.demand,
      exporters: exporters.map((e) => { const r = world.diplomacy?.relations.get(relationKey(e.id, recipient));
        return { id: e.id, surplus: Math.round(e.food!.stock - Math.max(e.food!.demand * 5, resourceReserve(e, "food"))), opinion: Math.round(r?.opinion ?? -999), trust: Math.round(r?.trust ?? -999),
          crisis: !!r?.crisis, route: !!findTradeRoute(world, e.id, recipient), treaty: hasTradeAgreement(world, e.id, recipient), alliance: hasTreaty(world, e.id, recipient, "alliance") }; }) }));
  }
  console.log(JSON.stringify({ seed, recipient, lines }, null, 0).slice(0, 0));
  console.log(lines.join("\n"));
} finally { console.info = info; }
