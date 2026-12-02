// Separates grain aid from commercial food trade for one blighted nation: no trade, natural relations, and forced friendly relations.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { getRelation } from "../../src/sim/diplomacy";
import { isNationActive } from "../../src/sim/nation-active";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawSeed, rawDays, rawFactor] = process.argv.slice(2);
const seed = Number(rawSeed), days = Number(rawDays), factor = Number(rawFactor ?? 0.05);
type Mode = "no-trade" | "trade" | "trade-friendly";

function run(mode: Mode) {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: true, config: { systems: createSimulationSettings({ tradeEnabled: mode !== "no-trade" }) } }));
  const info = console.info; console.info = () => undefined;
  try {
    while (world.time.fastTick < 200) stepSimulationDay(world);
    const food = (id: string) => world.nations.find((n) => n.id === id)!.food!;
    const pair = getAdjacentNationPairs(world).flatMap(([x, y]) => [[x, y], [y, x]] as const)
      .filter(([donor, recipient]) => food(donor).harvest >= food(donor).demand && food(recipient).harvest > 0)
      .sort((a, b) => food(a[1]).harvest / food(a[1]).demand - food(b[1]).harvest / food(b[1]).demand)[0];
    if (!pair) return { mode, error: "no donor/recipient pair" };
    const recipient = pair[1];
    const owners = getOwnerByMesoId(world);
    for (const region of world.mesoRegions) {
      const land = world.agriculturalLand?.get(region.id);
      if (land && owners.get(region.id) === recipient) land.harvest *= factor;
    }
    const others = world.nations.filter((n) => n.id !== recipient && isNationActive(n) && n.food);
    const donorStock = () => Math.round(others.reduce((sum, n) => sum + n.food!.stock, 0));
    const donorStart = donorStock();
    const seen = new Map<string, string>();
    const tally = { commercial: { dispatched: 0, delivered: 0, returned: 0 }, aid: { dispatched: 0, delivered: 0, returned: 0 }, foodToRecipient: 0 };
    let emptyDays = 0;
    const start = { opinion: 0, trust: 0 };
    const nearest = others.map((n) => getRelation(world, n.id, recipient));
    start.opinion = Math.round(nearest.reduce((s, r) => s + r.opinion, 0) / nearest.length);
    start.trust = Math.round(nearest.reduce((s, r) => s + r.trust, 0) / nearest.length);
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      if (mode === "trade-friendly" && world.time.fastTick % 50 === 0) {
        for (const n of others) { const r = getRelation(world, n.id, recipient); r.opinion = Math.max(r.opinion, 60); r.trust = Math.max(r.trust, 60); }
      }
      for (const deal of world.internationalTrade?.deals ?? []) {
        if (deal.offeredResource !== "food" || deal.buyerId !== recipient) continue;
        const bucket = deal.humanitarian ? tally.aid : tally.commercial;
        const before = seen.get(deal.id);
        if (before === undefined) { bucket.dispatched += 1; }
        if (deal.status === "delivered" && before !== "delivered") { bucket.delivered += 1; tally.foodToRecipient += deal.offeredAmount; }
        if (deal.status === "returned" && before !== "returned") bucket.returned += 1;
        seen.set(deal.id, deal.status);
      }
      if (world.time.fastTick % 10 === 0 && food(recipient).stock < 1) emptyDays += 10;
    }
    const end = others.map((n) => getRelation(world, n.id, recipient));
    return { mode, recipient, emptyDays, deaths: Math.round(food(recipient).deaths), finalStock: Math.round(food(recipient).stock),
      foodDelivered: Math.round(tally.foodToRecipient), commercial: tally.commercial, aid: tally.aid,
      otherStockChange: donorStock() - donorStart, opinionStart: start.opinion, trustStart: start.trust,
      opinionEnd: Math.round(end.reduce((s, r) => s + r.opinion, 0) / end.length), trustEnd: Math.round(end.reduce((s, r) => s + r.trust, 0) / end.length) };
  } finally { console.info = info; }
}

console.log(JSON.stringify({ seed, days, factor, results: (["no-trade", "trade", "trade-friendly"] as const).map(run) }));
