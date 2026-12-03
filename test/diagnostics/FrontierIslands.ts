// Prints land-component sizes and frontier clusters for default world-map seeds.
import { createDefaultWorldConfig } from "../../src/data/world-config";
import { createWorld } from "../../src/sim/create-world";
import { getFrontierLands } from "../../src/sim/frontier";
import { getOwnerByMesoId } from "../../src/sim/world-cache";

for (const seed of (process.argv.slice(2).map(Number).length ? process.argv.slice(2).map(Number) : [1, 2, 3])) {
  const config = createDefaultWorldConfig("world-map");
  config.seed = seed;
  const t = Date.now();
  const world = createWorld(config);
  const owners = getOwnerByMesoId(world);
  const land = world.mesoRegions.filter((r) => r.type !== "sea");
  const byId = new Map(land.map((r) => [r.id, r]));
  const seen = new Set<string>(); const comps: { size: number; owned: number }[] = [];
  for (const r of land) {
    if (seen.has(r.id)) continue;
    const q = [r.id]; seen.add(r.id);
    for (let i = 0; i < q.length; i++) for (const n of byId.get(q[i]!)!.neighbors) if (byId.has(n.id) && !seen.has(n.id)) { seen.add(n.id); q.push(n.id); }
    comps.push({ size: q.length, owned: q.filter((id) => owners.has(id)).length });
  }
  comps.sort((a, b) => b.size - a.size);
  const lands = getFrontierLands(world);
  console.log(`seed ${seed}: ${Date.now() - t}ms nations=${world.nations.length} land=${land.length} comps=${comps.length}`,
    comps.map((c) => `${c.size}/${c.owned}`).join(" "), `| frontier lands=${lands.length} sizes=${lands.map((l) => l.regionIds.length).join(",")}`);
}
