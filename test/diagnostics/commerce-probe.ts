// Prints a yearly digest of the commerce systems in a seeded world.
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { stepSimulationDay } from "../../src/sim/update";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createSeededWorld } from "../helpers/seeded-world";
import { withMutedSimulationLogs } from "../helpers/muted-logs";

const seed = Number(process.argv[2] ?? 1), years = Number(process.argv[3] ?? 20), quick = process.argv[4] !== "full";
const settings = createSimulationSettings({ warCampaignEnabled: true, politicalTurbulenceEnabled: true, defeatedFormationsEnabled: true, harvestWeatherEnabled: true });
const world = withMutedSimulationLogs(() => createSeededWorld({ seed, quick, config: { systems: settings } }));
const chronicle = createChronicle();
observeChronicle(world, chronicle);
console.log("nations", world.nations.length);
for (let day = 1; day <= years * 365; day++) {
  withMutedSimulationLogs(() => stepSimulationDay(world));
  if (day % 5 === 0) observeChronicle(world, chronicle);
  if (day % 365 === 0) {
    const c = world.commerce;
    console.log("year", day / 365, "deliv", world.internationalTrade?.delivered, "wars", world.wars.length, "hubs", c?.hubs.size, "guilds", c?.guilds.length, "cos", c?.companies.length,
      "prices", c && Object.entries(c.prices).map(([k, v]) => `${k[0]}${v.multiplier.toFixed(1)}`).join(" "),
      "phases", c && [...c.economies.values()].map((e) => e.phase[0]).join(""));
  }
}
const kinds = new Map<string, number>();
for (const e of chronicle.entries) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
console.log([...kinds].map(([k, v]) => `${k}:${v}`).join(" "));
for (const e of chronicle.entries.filter((x) => /hub|toll|blockade|guild|mercenary|boom|depression|price|embargo/.test(x.kind)).slice(0, 40)) console.log(Math.floor(e.fastTick / 365), e.kind, e.text);
