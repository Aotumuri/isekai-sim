// Prints how many districts each negotiated peace settlement transferred, to review peace-term greed.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { getWarNegotiationState } from "../../src/sim/war-negotiations";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const days = Number(process.argv[2] ?? 3000);
const sizes: number[] = []; let wars = 0;
for (const seed of [1, 2, 3]) {
  const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick: false, config: { systems: createSimulationSettings({}) } }));
  const seen = new Set<unknown>();
  for (let day = 0; day < days; day++) {
    withMutedSimulationLogs(() => stepSimulationDay(world));
    wars = Math.max(wars, world.wars.length);
    for (const settlement of getWarNegotiationState(world).settlements) {
      if (seen.has(settlement)) continue;
      seen.add(settlement);
      sizes.push(settlement.terms.demandedRegionIds.length);
    }
  }
}
const sorted = [...sizes].sort((a, b) => a - b);
console.log(JSON.stringify({ wars, settlements: sizes.length, sizes: sorted, mean: sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length) }));
