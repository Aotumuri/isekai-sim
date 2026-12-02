// Pirate havens that rise on unclaimed coasts, plunder weak harbors, and are hunted down by strong navies or grow into free ports.
import type { MesoRegionId } from "../worldgen/meso-region";
import { foundNationOnProvince } from "./colonies";
import { getNationPorts } from "./exploration";
import { getFrontierLands, type FrontierLand } from "./frontier";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { getNavalPower, getNavalSupremacyHolder } from "./naval-power";
import { createCombatShip } from "./create-units";
import { recordSimulationEvent } from "./simulation-settings";
import { createUnitId } from "./unit";
import { spendTreasury } from "./treasury";
import { getMesoById } from "./world-cache";
import type { WorldState } from "./world-state";

/** A pirate base on an unclaimed coast. */
export interface PirateHaven {
  id: string;
  crew: string;
  landId: string;
  /** Sea district the corsairs sail from. */
  seaId: MesoRegionId;
  /** Fleet strength in ship equivalents. */
  strength: number;
  foundedYear: number;
  raids: number;
  /** Plunder the crew has gathered. */
  loot: number;
}

/** Pirate havens of a world, by id. */
export interface PiracyState {
  havens: Map<string, PirateHaven>;
  nextNumber: number;
  lastYear?: number;
}

const CREW_ADJECTIVES = ["Crimson", "Black", "Salt", "Grey", "Storm", "Hollow", "Iron", "Pale"];
const CREW_NOUNS = ["Gulls", "Tide", "Wolves", "Corsairs", "Reavers", "Anchors", "Kraken", "Lanterns"];

/** Raids reach harbors within this share of the map width. */
export const RAID_RANGE = 0.5;

/** Fleet strength and age at which a haven proclaims a free port. */
export const FREE_PORT_STRENGTH = 6;
export const FREE_PORT_AGE_YEARS = 8;

/** Treasury taken by a raid, as a share of the balance and in absolute cap. */
export const RAID_SHARE = 0.08;
export const RAID_CAP = 8;

/** Treasury a nation pays to buy off a haven. */
export const TRIBUTE_COST = 3;

/**
 * Lists pirate havens.
 *
 * @param world World to read.
 * @returns Active havens in founding order.
 */
export function getPirateHavens(world: WorldState): PirateHaven[] {
  return [...(world.piracy?.havens.values() ?? [])];
}

function currentYear(world: WorldState): number {
  return Math.floor(world.time.fastTick / 365);
}

function findSeaNextTo(world: WorldState, land: FrontierLand): MesoRegionId | undefined {
  const regions = getMesoById(world);
  for (const id of land.regionIds) for (const next of regions.get(id)!.neighbors) if (regions.get(next.id)?.type === "sea") return next.id;
  return undefined;
}

function centerOf(world: WorldState, id: MesoRegionId) {
  return getMesoById(world).get(id)!.center;
}

function distanceBetween(world: WorldState, a: MesoRegionId, b: MesoRegionId): number {
  const from = centerOf(world, a), to = centerOf(world, b);
  return Math.hypot(from.x - to.x, from.y - to.y) / Math.max(1, world.width);
}

function raidHaven(world: WorldState, haven: PirateHaven, land: FrontierLand, year: number): void {
  const seed = world.worldSeed ?? 0;
  const victims = world.nations.filter((nation) => isNationActive(nation)).map((nation) => {
    const ports = getNationPorts(world, nation.id).filter((id) => distanceBetween(world, id, haven.seaId) <= RAID_RANGE);
    return { nation, ports };
  }).filter(({ ports }) => ports.length > 0);
  if (!victims.length) return;
  const { nation } = victims[identityHash(`${seed}:${haven.id}:victim:${year}`) % victims.length]!;
  const navy = getNavalPower(world, nation.id);
  if (navy >= haven.strength * 1.2) {
    world.piracy!.havens.delete(haven.id);
    recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
      message: `Pirates routed in ${nation.id}: its fleet destroyed the ${haven.crew} at ${land.name}.` });
    return;
  }
  haven.raids += 1;
  const character = getNationCharacter(world, nation.id);
  if (character.thrift >= 0.6 && spendTreasury(nation.treasury, "aid", TRIBUTE_COST)) {
    haven.loot += TRIBUTE_COST;
    haven.strength += 0.3;
    recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
      message: `Pirate tribute in ${nation.id}: paid the ${haven.crew} to spare its ships.` });
    return;
  }
  const loss = Math.min(RAID_CAP, (nation.treasury?.balance ?? 0) * RAID_SHARE);
  if (nation.treasury && loss > 0) nation.treasury.balance -= loss;
  haven.loot += loss;
  haven.strength += 0.5;
  recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
    message: `Pirate raid in ${nation.id}: the ${haven.crew} plundered the harbor.` });
}

function proclaimFreePort(world: WorldState, haven: PirateHaven, land: FrontierLand): void {
  const regions = getMesoById(world);
  const harbor = land.regionIds.find((id) => regions.get(id)!.neighbors.some((next) => regions.get(next.id)?.type === "sea")) ?? land.regionIds[0]!;
  const nation = foundNationOnProvince(world, land.regionIds, null);
  nation.name = `${land.name} Free Port`;
  land.settledBy = nation.id;
  regions.get(harbor)!.building = regions.get(harbor)!.building === "capital" ? "capital" : "port";
  for (let i = 0; i < 2; i++) world.units.push(createCombatShip(createUnitId(world.unitIdCounter++), nation.id, haven.seaId));
  world.buildingVersion++;
  world.piracy!.havens.delete(haven.id);
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Free port founded in ${nation.id}: the ${haven.crew} proclaimed ${land.name}.` });
}

/** Treasury a privateering raid can take and the chance (percent) per war and year. */
export const PRIVATEER_CAP = 6;
export const PRIVATEER_PERCENT = 40;

// A nation that cannot match its enemy at sea licenses privateers to prey on the enemy's shipping.
function runPrivateers(world: WorldState, year: number): void {
  const seed = world.worldSeed ?? 0;
  for (const war of world.wars) {
    const [a, b] = [war.nationAId, war.nationBId].map((id) => world.nations.find((nation) => nation.id === id));
    if (!a || !b || !isNationActive(a) || !isNationActive(b)) continue;
    const powerA = getNavalPower(world, a.id), powerB = getNavalPower(world, b.id);
    const [weak, strong] = powerA <= powerB ? [a, b] : [b, a];
    if (Math.min(powerA, powerB) > Math.max(powerA, powerB) * 0.7 || !getNationPorts(world, weak.id).length || !getNationPorts(world, strong.id).length) continue;
    if (identityHash(`${seed}:${war.id}:privateers:${year}`) % 100 >= PRIVATEER_PERCENT) continue;
    const loot = Math.min(PRIVATEER_CAP, (strong.treasury?.balance ?? 0) * RAID_SHARE);
    if (loot <= 0 || !strong.treasury) continue;
    strong.treasury.balance -= loot;
    if (weak.treasury) weak.treasury.balance += loot;
    recordSimulationEvent(world, { category: "military", nationIds: [weak.id, strong.id],
      message: `Privateers in ${weak.id}: its privateers plundered the shipping of ${strong.id}.` });
  }
}

/**
 * Reviews pirates once per in-world year: new havens appear, each haven raids or is hunted, and the mightiest may found a free port.
 *
 * @param world World to update.
 */
export function updatePiracy(world: WorldState): void {
  if (!world.frontier || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const state: PiracyState = world.piracy ??= { havens: new Map(), nextNumber: 0 };
  const year = currentYear(world);
  if (state.lastYear === year) return;
  state.lastYear = year;
  const seed = world.worldSeed ?? 0;
  const lands = new Map(getFrontierLands(world).map((land) => [land.id, land]));
  runPrivateers(world, year);
  for (const haven of [...state.havens.values()]) {
    const land = lands.get(haven.landId);
    if (!land || land.settledBy) { state.havens.delete(haven.id); continue; }
    if (haven.strength >= FREE_PORT_STRENGTH && year - haven.foundedYear >= FREE_PORT_AGE_YEARS) { proclaimFreePort(world, haven, land); continue; }
    raidHaven(world, haven, land, year);
  }
  const limit = 1 + Math.floor(lands.size / 8);
  if (state.havens.size >= limit) return;
  // Pirates thrive where no fleet rules the waves.
  const chance = getNavalSupremacyHolder(world) ? 12 : 30;
  if (identityHash(`${seed}:pirates:${year}`) % 100 >= chance) return;
  const taken = new Set([...state.havens.values()].map((haven) => haven.landId));
  const candidates = [...lands.values()].filter((land) => !land.settledBy && !taken.has(land.id) && findSeaNextTo(world, land))
    .sort((a, b) => identityHash(`${seed}:haven-site:${year}:${a.id}`) - identityHash(`${seed}:haven-site:${year}:${b.id}`));
  const land = candidates[0];
  if (!land) return;
  const hash = identityHash(`${seed}:crew:${state.nextNumber}`);
  const used = new Set([...state.havens.values()].map((haven) => haven.crew));
  let crew = `${CREW_ADJECTIVES[hash % CREW_ADJECTIVES.length]} ${CREW_NOUNS[(hash >>> 8) % CREW_NOUNS.length]}`;
  for (let i = 1; used.has(crew); i++) crew = `${CREW_ADJECTIVES[(hash + i) % CREW_ADJECTIVES.length]} ${CREW_NOUNS[(hash >>> 8) % CREW_NOUNS.length]}`;
  const haven: PirateHaven = { id: `haven-${state.nextNumber++}`, crew, landId: land.id, seaId: findSeaNextTo(world, land)!, strength: 1.5, foundedYear: year, raids: 0, loot: 0 };
  state.havens.set(haven.id, haven);
  recordSimulationEvent(world, { category: "military", nationIds: [], message: `Pirate haven: the ${crew} took a base at ${land.name}.` });
}
