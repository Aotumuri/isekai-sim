import type { MicroRegion, MicroRegionId } from "./micro-region";
import type { MicroRegionEdge } from "./micro-region-edge";

/**
 * Builds one undirected edge for every neighbor pair of the micro regions.
 *
 * @param microRegions Regions whose neighbor lists define the edges.
 * @returns Edges ordered by the first region that lists them, with that region as `a`.
 */
export function createMicroRegionEdges(microRegions: MicroRegion[]): MicroRegionEdge[] {
  const edges: MicroRegionEdge[] = [];
  const indexById = new Map<MicroRegionId, number>();
  microRegions.forEach((region, index) => indexById.set(region.id, index));

  microRegions.forEach((region, index) => {
    for (const neighborId of region.neighbors) {
      const neighborIndex = indexById.get(neighborId);
      // A pair is emitted by the earlier region; a one-sided listing is emitted by its only lister.
      if (neighborIndex !== undefined && neighborIndex < index && microRegions[neighborIndex]!.neighbors.includes(region.id)) continue;
      edges.push({ a: region.id, b: neighborId, hasRiver: false });
    }
  });

  return edges;
}
