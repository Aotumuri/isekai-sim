// Compares the same harvest shock with trade (and thus grain aid) enabled and disabled.
import { getRelation, proposeTreaty } from "../../src/sim/diplomacy";
import { stepSimulationDay } from "../../src/sim/update";
import { findTradeRoute } from "../../src/sim/international-trade";
import { updateSupplyAssessment } from "../../src/sim/supply-assessment";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSocietyWorld } from "../helpers/society-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const [rawMode, rawDays] = process.argv.slice(2);
if (rawMode !== "aid" && rawMode !== "no-aid" && rawMode !== "aid-treaty") throw new Error("Usage: grain-aid-ab.ts aid|no-aid|aid-treaty DAYS");
const world = createSocietyWorld();
updateSupplyAssessment(world);
world.settings!.tradeEnabled = rawMode !== "no-aid";
const [a, b] = getAdjacentNationPairs(world).find(([x, y]) => findTradeRoute(world, x, y))!;
const donor = world.nations.find((nation) => nation.id === a)!, recipient = world.nations.find((nation) => nation.id === b)!;
const relation = getRelation(world, a, b);
relation.opinion = 70; relation.trust = 70;
const treaty = rawMode === "aid-treaty" ? proposeTreaty(world, a, b, "trade") : false;
if (!recipient.food || !donor.food) throw new Error("Food supply is not initialized");
// Shock: the recipient's harvest halves while the donor keeps a surplus.
recipient.food.harvest = recipient.food.demand * 0.5;
recipient.food.stock = recipient.food.demand * 2;
donor.food.stock = donor.food.demand * 20;
const days = Number(rawDays), rows: unknown[] = [];
const info = console.info; console.info = () => undefined;
try {
  withMutedSimulationLogs(() => {
    while (world.time.fastTick < days) {
      stepSimulationDay(world);
      if (world.time.fastTick % 100 === 0) rows.push({ day: world.time.fastTick, recipientStock: Math.round(recipient.food!.stock), recipientCash: Math.round(recipient.treasury?.balance ?? -1), recipientDemand: Math.round(recipient.food!.demand), donorStock: Math.round(donor.food!.stock), opinion: Math.round(relation.opinion), trust: Math.round(relation.trust), aidDeliveries: world.diplomacy?.aidDeliveries ?? 0, tradeDeliveries: world.diplomacy?.tradeDeliveries ?? 0 });
    }
  });
} finally { console.info = info; }
console.log(JSON.stringify({ treaty, recipientCash: Math.round(recipient.treasury?.balance ?? -1), mode: rawMode, donor: a, recipient: b, rows }));
