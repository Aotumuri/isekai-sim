// Verifies that rulers age, die with an epithet and are succeeded, once per year and deterministically.
import assert from "node:assert/strict";
import test from "node:test";
import { getNationCharacter } from "../../src/sim/nation-character";
import { getNationalPolitics } from "../../src/sim/politics";
import { drawRulerName, installHeir, isElectiveMonarchy, judgeReign, updateRulers } from "../../src/sim/rulers";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return world;
}

function advance(world: ReturnType<typeof scene>, year: number) {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36 + 10;
  updateRulers(world);
}

test("ruler names are deterministic Latin-alphabet names", () => {
  const world = scene();
  assert.equal(drawRulerName(world, "nation-0", 3), drawRulerName(world, "nation-0", 3));
  assert.match(drawRulerName(world, "nation-0", 3), /^[A-Za-z]+$/);
});

test("rulers are installed once and later die with an epithet and an heir", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  const first = nation.ruler!;
  assert(first);
  assert.equal(nation.rulerCount, 1);
  advance(world, 1);
  assert.equal(nation.ruler, first);
  advance(world, first.diesYear + 1);
  assert.notEqual(nation.ruler, first);
  assert.equal(nation.rulerCount, 2);
  const messages = (world.events ?? []).filter((event) => event.nationIds.includes(nation.id)).map((event) => event.message);
  assert(messages.some((message) => /^Ruler died in .+: \w+ the \w+ after \d+ years\.$/.test(message)));
  assert(messages.some((message) => message.startsWith("Succession")));
});

test("a reign's record decides the epithet", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  const ruler = { ...nation.ruler! };
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: Math.ceil(nation.macroRegionIds.length / 1.5) }), "conqueror");
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: nation.macroRegionIds.length * 2 }), "hapless");
  assert.equal(judgeReign(world, nation, { ...ruler, startCapitalFalls: nation.capitalFallCount - 1 }), "unlucky");
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: nation.macroRegionIds.length }), "steady");
});

test("the chronicle records the ruler's name and epithet", () => {
  const world = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  advance(world, 1);
  advance(world, world.nations[0]!.ruler!.diesYear + 1);
  observeChronicle(world, chronicle);
  const died = chronicle.entries.find((entry) => entry.kind === "ruler-died");
  assert(died);
  assert.equal(died.names.length, 5);
  assert.match(died.text, /died after \d+ years in office/);
});

test("a ruler can be slain when the capital falls and is replaced at once", () => {
  const world = scene();
  advance(world, 1);
  let slain = 0;
  for (const nation of world.nations) {
    const before = nation.ruler!;
    for (let fall = 1; fall < 40 && nation.ruler === before; fall++) {
      nation.capitalFallCount += 1;
      advance(world, 1);
    }
    if (nation.ruler !== before) slain += 1;
  }
  assert(slain > 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Ruler slain in ")));
});

test("some successions shift the nation's doctrine and announce it", () => {
  const world = scene();
  advance(world, 1);
  let shifted = 0;
  for (const nation of world.nations) {
    const before = nation.character?.doctrine;
    for (let fall = 1; fall < 80; fall++) {
      nation.capitalFallCount += 1;
      advance(world, 1);
      if (nation.character && nation.character.doctrine !== before) { shifted += 1; break; }
    }
  }
  assert(shifted > 0);
  assert((world.events ?? []).some((event) => /^Doctrine shift in .+ path\.$/.test(event.message)));
});

test("a disputed succession can drag a royal in-law into a war of succession", async () => {
  const { getAdjacentNationPairs } = await import("../../src/sim/world-cache");
  const { getRelation } = await import("../../src/sim/diplomacy");
  const world = scene();
  advance(world, 1);
  const [a, b] = getAdjacentNationPairs(world)[0]!;
  const nation = world.nations.find((item) => item.id === a)!;
  for (let year = 2; year < 400 && !world.wars.some((war) => war.cause === "succession"); year++) {
    getRelation(world, a, b).treaties = [{ type: "dynastic", expiresAtSlowTick: Number.MAX_SAFE_INTEGER }];
    nation.ruler!.diesYear = year;
    advance(world, year);
  }
  const war = world.wars.find((item) => item.cause === "succession");
  assert(war);
  assert.equal(war.aggressorId, b);
  assert.equal(war.defenderId, a);
});

test("the form of government follows politics, faith, size and federation", async () => {
  const { getGovernmentForm, isElectedForm } = await import("../../src/sim/government-forms");
  const { getNationalPolitics } = await import("../../src/sim/politics");
  const world = scene();
  const nation = world.nations[0]!;
  const politics = getNationalPolitics(world, nation);
  nation.identityGovernment = undefined; nation.populationPolicy = undefined;
  politics.system = "democracy";
  assert.equal(getGovernmentForm(world, nation), "republic");
  politics.system = "monarchy";
  assert(["kingdom", "empire"].includes(getGovernmentForm(world, nation)));
  nation.populationPolicy = { type: "religious", group: 0 } as never;
  assert.equal(getGovernmentForm(world, nation), "theocracy");
  assert.equal(isElectedForm("republic"), true);
  assert.equal(isElectedForm("kingdom"), false);
});

test("a disputed succession amid heavy unrest can topple a monarchy", async () => {
  const { getNationalPolitics } = await import("../../src/sim/politics");
  const world = scene();
  advance(world, 1);
  const nation = world.nations[0]!;
  getNationalPolitics(world, nation).system = "monarchy";
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 90, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  for (let year = 2; year < 800 && nation.politics!.system === "monarchy"; year++) {
    world.domesticUnrest.byNationId.get(nation.id)!.pressure = 90;
    nation.ruler!.diesYear = year;
    advance(world, year);
  }
  assert.equal(nation.politics!.system, "democracy");
  assert((world.events ?? []).some((event) => event.message.startsWith("Regime change in ")));
});

test("ruler rapport is symmetric, bounded and tilts opinions", async () => {
  const { getRulerRapport, MAX_RULER_RAPPORT } = await import("../../src/sim/ruler-rapport");
  const world = scene();
  advance(world, 1);
  const [a, b] = world.nations;
  assert.equal(getRulerRapport(world, a!, b!), getRulerRapport(world, b!, a!));
  const seen = new Set<number>();
  for (let index = 0; index < 400; index++) {
    a!.ruler = { ...a!.ruler!, name: `Test${index}` };
    const rapport = getRulerRapport(world, a!, b!);
    assert(Math.abs(rapport) <= MAX_RULER_RAPPORT);
    seen.add(Math.sign(rapport));
  }
  assert.deepEqual([...seen].sort(), [-1, 0, 1]);
});

test("a succession can pass the crown to a stronger royal in-law and make the nation a subject", async () => {
  const { getNationalPolitics } = await import("../../src/sim/politics");
  const { getRelation } = await import("../../src/sim/diplomacy");
  const { getSubjectOverlord } = await import("../../src/sim/subject-governments");
  const world = scene();
  advance(world, 1);
  world.wars.length = 0;
  const [weak, strong] = [world.nations[0]!, world.nations.reduce((best, nation) => nation.macroRegionIds.length > best.macroRegionIds.length ? nation : best)];
  if (weak === strong) return;
  getNationalPolitics(world, weak).system = "monarchy";
  getNationalPolitics(world, strong).system = "monarchy";
  for (let year = 2; year < 600 && !getSubjectOverlord(world, weak.id); year++) {
    getRelation(world, weak.id, strong.id).treaties = [{ type: "dynastic", expiresAtSlowTick: Number.MAX_SAFE_INTEGER }];
    weak.ruler!.diesYear = year;
    // Keep unrest out of the way so a dispute cannot topple the monarchy first.
    world.domesticUnrest = { byNationId: new Map() };
    // A war of succession would block the union, so clear wars as well.
    world.wars.length = 0;
    advance(world, year);
  }
  assert.equal(getSubjectOverlord(world, weak.id), strong.id);
  assert((world.events ?? []).some((event) => event.message.startsWith("Personal union: ")));
});

test("some hereditary successions bring a child ruler under a regent who later hands over", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  let year = 1;
  const nation = world.nations[0]!;
  nation.politics = { ...(nation.politics as object), system: "monarchy" } as typeof nation.politics;
  for (; year < 400 && !(world.events ?? []).some((event) => event.message.startsWith("Regency in ")); year++) {
    world.time.slowTick = year * 36;
    world.time.fastTick = year * 365 + 100;
    for (const other of world.nations) { other.rulerCheckYear = undefined; if (other.ruler) other.ruler.diesYear = 0; }
    updateRulers(world);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Regency in ")));
  for (const stop = year + 8; year < stop; year++) {
    world.time.slowTick = year * 36;
    world.time.fastTick = year * 365 + 100;
    for (const other of world.nations) other.rulerCheckYear = undefined;
    updateRulers(world);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Coming of age in ")));
});

test("rulers are sometimes assassinated, which installs an heir before the reign would end", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const chronicle = createChronicle();
  for (let year = 1; year < 600; year++) {
    world.time.slowTick = year * 36;
    world.time.fastTick = year * 365 + 100;
    updateRulers(world);
    for (const nation of world.nations) if (nation.ruler) nation.ruler.diesYear = year + 50;
    observeChronicle(world, chronicle);
  }
  assert(chronicle.entries.some((entry) => entry.kind === "ruler-assassinated"));
});

test("a hereditary ruler facing high unrest sometimes abdicates and the unrest eases", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const nation = world.nations[0]!;
  getNationalPolitics(world, nation).system = "monarchy";
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 90, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  for (let year = 1; year < 300 && !(world.events ?? []).some((event) => event.message.startsWith("Abdication in ")); year++) {
    world.time.slowTick = year * 36;
    world.time.fastTick = year * 365 + 100;
    for (const other of world.nations) if (other.ruler) other.ruler.diesYear = year + 50;
    world.domesticUnrest!.byNationId.get(nation.id)!.pressure = 90;
    updateRulers(world);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Abdication in ")));
  assert(world.domesticUnrest!.byNationId.get(nation.id)!.pressure <= 70);
});

test("a conqueror's heir who shifts doctrine turns to expansion or pragmatism", () => {
  const world = scene();
  advance(world, 1);
  let shifts = 0;
  for (const nation of world.nations.filter((item) => item.macroRegionIds.length >= 3)) {
    for (let year = 2; year < 60; year++) {
      const before = getNationCharacter(world, nation.id).doctrine;
      const seen = new Set(world.events ?? []);
      nation.ruler!.startLand = Math.max(1, Math.floor(nation.macroRegionIds.length / 3));
      nation.ruler!.startCapitalFalls = nation.capitalFallCount;
      nation.ruler!.diesYear = year;
      world.time.slowTick = year * 36;
      world.time.fastTick = year * 365 + 100;
      nation.rulerCheckYear = undefined;
      updateRulers(world);
      const fresh = (world.events ?? []).filter((event) => !seen.has(event) && event.nationIds.includes(nation.id));
      const natural = fresh.some((event) => event.message.startsWith("Ruler died")) && !fresh.some((event) => /^(Ruler assassinated|Abdication|Ruler slain)/.test(event.message));
      const shift = fresh.map((event) => /toward the (\w+) path/.exec(event.message)).find(Boolean);
      if (natural && shift) { shifts += 1; assert(["expansionist", "pragmatist"].includes(shift[1]!), `${before} -> ${shift[1]}`); }
    }
  }
  assert(shifts > 0);
});

test("a ruler celebrates a jubilee after twenty years on the throne", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  const ruler = nation.ruler!;
  ruler.enthronedYear = 5;
  ruler.diesYear = 100;
  advance(world, 24);
  assert(!(world.events ?? []).some((event) => event.message.startsWith("Jubilee in ")));
  advance(world, 25);
  assert(world.events?.some((event) => event.message.startsWith("Jubilee in ") && event.message.includes(`${ruler.name} marks 20 years`)));
});

function coupScene(multiRegion: boolean) {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const nation = world.nations.find((item) => item.macroRegionIds.length >= 3)!;
  if (!multiRegion) nation.macroRegionIds = nation.macroRegionIds.slice(0, 1);
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 90, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  return { world, nation };
}

function runUntilCoup(world: ReturnType<typeof coupScene>["world"], nationId: string, pattern: RegExp) {
  for (let year = 1; year < 400 && !(world.events ?? []).some((event) => pattern.test(event.message)); year++) {
    world.time.slowTick = year * 36;
    world.time.fastTick = year * 365 + 100;
    for (const other of world.nations) if (other.ruler) other.ruler.diesYear = year + 50;
    world.domesticUnrest!.byNationId.get(nationId as never)!.pressure = 90;
    updateRulers(world);
  }
}

test("a coup in a multi-province realm usually splits the army into a civil war", () => {
  const { world, nation } = coupScene(true);
  const land = nation.macroRegionIds.length;
  runUntilCoup(world, nation.id, /^Coup attempt in /);
  const event = (world.events ?? []).find((item) => item.message.startsWith("Coup attempt in "));
  assert(event);
  const rebelId = event.nationIds[1]!;
  assert(world.wars.some((war) => war.aggressorId === rebelId && war.defenderId === nation.id));
  assert(nation.macroRegionIds.length < land);
  assert(world.nations.find((item) => item.id === rebelId)?.ruler);
});

test("a coup in a single-province nation can still seize power cleanly", () => {
  const { world, nation } = coupScene(false);
  const before = nation.ruler;
  runUntilCoup(world, nation.id, /^Coup in /);
  assert((world.events ?? []).some((event) => event.message.startsWith("Coup in ")));
  assert.notEqual(nation.ruler, before);
});

test("an elective monarchy elects its ruler without a regency", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  for (const item of world.nations) getNationalPolitics(world, item).system = "monarchy";
  let nation = undefined as (typeof world.nations)[number] | undefined;
  for (let seed = 0; seed < 200 && !nation; seed++) {
    world.worldSeed = seed;
    nation = world.nations.find((item) => isElectiveMonarchy(world, item));
  }
  assert(nation);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  installHeir(world, nation, 10, 0);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "succession" && entry.text.includes(nation!.ruler!.name.split(" ")[0]!)));
  assert.equal(nation.ruler?.regent, undefined);
});

test("the death of a ruler after a very long reign unsettles the realm", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  nation.ruler!.enthronedYear = -50;
  nation.ruler!.diesYear = 2;
  advance(world, 2);
  assert((world.events ?? []).some((event) => event.nationIds.includes(nation.id) && event.message.startsWith("Long reign ends in ")));
});
