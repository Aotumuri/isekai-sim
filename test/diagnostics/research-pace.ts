// Prints how far national research levels progress over several in-world years.
import { createSeededWorld } from "../helpers/seeded-world";
import { stepSimulationDay } from "../../src/sim/update";

const world = createSeededWorld({ quick: true, config: { systems: { mobilizationEnabled: true, diplomacyEnabled: true, researchEnabled: true, armsAidEnabled: true, tradeEnabled: true } } });
const years = Number(process.argv[2] ?? 10);
for (let year = 1; year <= years; year++) {
  for (let day = 0; day < 365; day++) stepSimulationDay(world);
  const totals = [...(world.research?.byNationId.entries() ?? [])].map(([id, root]) =>
    `${id}:${[root, ...Object.values(root.programs ?? {})].map((p) => Object.values(p.levels).reduce((a, b) => a + b, 0)).join("/")}`);
  console.log(`year ${year}`, totals.join(" "));
}
