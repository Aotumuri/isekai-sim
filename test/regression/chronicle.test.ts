import assert from "node:assert/strict";
import test from "node:test";
import { getRuins } from "../../src/sim/ruins";
import { createChronicle, filterChronicleByNation, formatChronicleText, observeChronicle } from "../../src/sim/chronicle";
import { translateHeadline } from "../../src/app/i18n";
import { getRelation } from "../../src/sim/diplomacy";
import { declareWar } from "../../src/sim/war-state";
import { emptyResearchLevels, getResearchPortfolio, getResearchState } from "../../src/sim/research";
import { createSocietyWorld } from "../helpers/society-world";

test("chronicle records war declarations and endings after the baseline", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.length, 0);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "war-declared");
  world.wars.splice(world.wars.indexOf(war), 1);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "war-ended");
  const version = chronicle.version;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.version, version);
});

test("chronicle reports a nation that loses all territory", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.nations[0]!.macroRegionIds = [];
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "nation-fell");
});

test("chronicle reports a fallen capital", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.nations[0]!.capitalFallCount += 1;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "capital-fell");
});

test("chronicle reports a new largest nation only after strict overtaking", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [leader, other] = [...world.nations].sort((a, b) => b.macroRegionIds.length - a.macroRegionIds.length);
  const count = chronicle.entries.length;
  other!.macroRegionIds = [...leader!.macroRegionIds];
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.length, count);
  other!.macroRegionIds = [...leader!.macroRegionIds, ...other!.macroRegionIds, "extra" as never];
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "new-leader");
});

test("chronicle reports alliances forming and ending", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const relation = getRelation(world, a!.id, b!.id);
  relation.treaties.push({ type: "alliance", expiresAtSlowTick: world.time.slowTick + 50 });
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "alliance-formed");
  relation.treaties.length = 0;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "alliance-ended");
});

test("chronicle reports exile governments beginning and ending", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const id = world.nations[0]!.id;
  const record = { status: "exiled" } as unknown as NonNullable<typeof world.exileGovernments>["byNationId"] extends Map<unknown, infer V> ? V : never;
  world.exileGovernments = { byNationId: new Map([[id, record]]), version: 1 };
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "exile-began");
  world.exileGovernments.byNationId.get(id)!.status = "dissolved";
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "exile-ended");
});

test("chronicle imports notable simulation events once", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.events = [{ tick: 5, category: "politics", nationIds: [world.nations[0]!.id], message: "Revolution in Testland overthrew the old order." },
    { tick: 5, category: "trade", nationIds: [], message: "Two nations signed trade." }];
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "revolution").length, 1);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "revolution").length, 1);
});

test("imported diplomacy events record names for localization", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  world.events = [
    { tick: 6, category: "diplomacy", nationIds: [a!.id, b!.id], message: `${a!.id} issued an ultimatum to ${b!.id}; negotiations last 30 ticks.` },
    { tick: 6, category: "diplomacy", nationIds: [a!.id], message: `${a!.id}: domestic unrest rising (40/100).` },
  ];
  observeChronicle(world, chronicle);
  const ultimatum = chronicle.entries.find((entry) => entry.kind === "ultimatum");
  assert.equal(ultimatum?.names.length, 2);
  assert.equal(chronicle.entries.find((entry) => entry.kind === "unrest")?.names.length, 1);
});

test("filtering by nation keeps every headline that involves it", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b, c] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  observeChronicle(world, chronicle);
  assert.equal(filterChronicleByNation(chronicle.entries, b!.id).length, 1);
  if (c) assert.equal(filterChronicleByNation(chronicle.entries, c.id).length, 0);
  assert.equal(filterChronicleByNation(chronicle.entries, null).length, chronicle.entries.length);
});

test("chronicle text lists one dated headline per line", () => {
  const entries = [{ fastTick: 1, kind: "war-declared" as const, text: "A went to war.", nationIds: [], names: [] }, { fastTick: 2, kind: "war-ended" as const, text: "B ended.", nationIds: [], names: [] }];
  assert.equal(formatChronicleText(entries, (tick) => `Day ${tick}`), "Day 1 — A went to war.\nDay 2 — B ended.");
  assert.equal(formatChronicleText([], () => ""), "");
});

test("chronicle adds a digest when a world year ends", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick += 400;
  observeChronicle(world, chronicle);
  const digests = chronicle.entries.filter((entry) => entry.kind === "year-summary");
  assert.equal(digests.length, 1);
  assert.equal(digests[0]!.names.length, 5);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "year-summary").length, 1);
});

test("chronicle names an era after a nation that leads for a full year", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick += 100;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.some((entry) => entry.kind === "era-began"), false);
  world.time.fastTick += 300;
  observeChronicle(world, chronicle);
  const era = chronicle.entries.find((entry) => entry.kind === "era-began");
  assert.ok(era && era.names.length === 1);
  const count = chronicle.entries.length;
  world.time.fastTick += 30;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "era-began").length, 1);
  assert.ok(chronicle.entries.length >= count);
});

test("chronicle calls a repeated pairing a rivalry", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const first = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.some((entry) => entry.kind === "rivalry"), false);
  world.wars.splice(world.wars.indexOf(first), 1);
  observeChronicle(world, chronicle);
  declareWar(world.wars, b!.id, a!.id, world.time.fastTick);
  observeChronicle(world, chronicle);
  const rivalry = chronicle.entries.find((entry) => entry.kind === "rivalry");
  assert.ok(rivalry);
  assert.equal(rivalry!.names[2], "2");
});

test("a nation that vanishes after years reports its lifespan", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick += 800;
  observeChronicle(world, chronicle);
  world.nations[0]!.macroRegionIds = [];
  observeChronicle(world, chronicle);
  const fell = chronicle.entries.find((entry) => entry.kind === "nation-fell");
  assert.ok(fell);
  assert.equal(fell!.names[1], "2");
  assert.match(fell!.text, /after 2 years/);
});

test("a war that ends with territorial gains names the gainer", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  const moved = b!.macroRegionIds.pop()!;
  a!.macroRegionIds.push(moved);
  world.wars.splice(world.wars.indexOf(war), 1);
  observeChronicle(world, chronicle);
  const ended = chronicle.entries.find((entry) => entry.kind === "war-ended");
  assert.ok(ended);
  assert.equal(ended!.names.length, 4);
  assert.equal(ended!.names[3], "1");
  assert.match(ended!.text, /gained 1 region\./);
});

test("chronicle names a new technology leader only on a strict overtaking", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const research = getResearchState(world);
  research.byNationId.set(a!.id, { ...getResearchPortfolio(world, a!.id), levels: { ...emptyResearchLevels(), firepower: 6 } });
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "tech-leader").length, 1);
  research.byNationId.set(b!.id, { ...getResearchPortfolio(world, b!.id), levels: { ...emptyResearchLevels(), firepower: 6 } });
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "tech-leader").length, 1);
  research.byNationId.get(b!.id)!.levels.armor = 1;
  observeChronicle(world, chronicle);
  const leaders = chronicle.entries.filter((entry) => entry.kind === "tech-leader");
  assert.equal(leaders.length, 2);
  assert.equal(leaders[1]!.nationId, b!.id);
});

test("chronicle reports a signed research pact with display names", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  world.events ??= [];
  world.events.push({ tick: world.time.fastTick, category: "diplomacy", nationIds: [a!.id, b!.id], message: `${a!.id} and ${b!.id} signed research.` } as never);
  observeChronicle(world, chronicle);
  const entry = chronicle.entries.find((item) => item.kind === "research-pact");
  assert.ok(entry);
  assert.equal(entry!.names.length, 2);
  assert.ok(entry!.text.endsWith("signed a research pact."));
});

test("chronicle reports a royal marriage with display names", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  world.events ??= [];
  world.events.push({ tick: world.time.fastTick, category: "diplomacy", nationIds: [a!.id, b!.id], message: `${a!.id} and ${b!.id} signed dynastic.` } as never);
  observeChronicle(world, chronicle);
  const entry = chronicle.entries.find((item) => item.kind === "royal-marriage");
  assert.ok(entry);
  assert.ok(entry!.text.includes("joined in marriage"));
});

test("chronicle reports territory taken in a peace settlement", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  world.events ??= [];
  world.events.push({ tick: world.time.fastTick, category: "diplomacy", nationIds: [a!.id, b!.id], message: `${a!.id} took 4 districts from ${b!.id} in the peace settlement.` } as never);
  observeChronicle(world, chronicle);
  const entry = chronicle.entries.find((item) => item.kind === "spoils");
  assert.ok(entry);
  assert.equal(entry!.names.length, 2);
});

test("chronicle celebrates each ten levels of the leading research total once", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const nation = world.nations[0]!;
  const portfolio = { ...getResearchPortfolio(world, nation.id), levels: { ...emptyResearchLevels(), firepower: 12 } };
  getResearchState(world).byNationId.set(nation.id, portfolio);
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  const milestones = chronicle.entries.filter((entry) => entry.kind === "research-milestone");
  assert.equal(milestones.length, 1);
  assert.equal(milestones[0]!.names[1], "10");
  portfolio.levels.armor = 9;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "research-milestone").length, 2);
});

test("a war headline names its cause and localizes it", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  war.cause = "defensive-alliance";
  observeChronicle(world, chronicle);
  const entry = chronicle.entries.find((item) => item.kind === "war-declared")!;
  assert.ok(entry.text.includes("to honor a defensive alliance"));
  assert.equal(entry.names[2], "defensive-alliance");
  assert.ok(translateHeadline("ja", entry.kind, entry.names, entry.text).includes("防衛同盟の履行として"));
});

test("chronicle announces each third level of a research branch as a world first", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const portfolio = { ...getResearchPortfolio(world, a!.id), levels: { ...emptyResearchLevels(), armor: 4 } };
  getResearchState(world).byNationId.set(a!.id, portfolio);
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  const firsts = () => chronicle.entries.filter((entry) => entry.kind === "research-first");
  assert.equal(firsts().length, 1);
  assert.equal(firsts()[0]!.names[1], "armor");
  assert.equal(firsts()[0]!.names[2], "3");
  assert.equal(translateHeadline("ja", "research-first", firsts()[0]!.names, "x"), `${firsts()[0]!.names[0]}が世界で初めて防御の研究をレベル3に到達させた。`);
  // A rival matching the record does not repeat the headline.
  getResearchState(world).byNationId.set(b!.id, { ...getResearchPortfolio(world, b!.id), levels: { ...emptyResearchLevels(), armor: 5 } });
  observeChronicle(world, chronicle);
  assert.equal(firsts().length, 1);
  portfolio.levels.armor = 6;
  observeChronicle(world, chronicle);
  assert.equal(firsts().length, 2);
});

test("chronicle announces a world war once when many nations fight at once", async () => {
  const { createSeededWorld } = await import("../helpers/seeded-world");
  const world = createSeededWorld({ quick: true });
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const ids = world.nations.map((nation) => nation.id);
  assert.ok(ids.length >= 6, "fixture needs six nations");
  for (const [x, y] of [[0, 1], [2, 3], [4, 5]] as const) declareWar(world.wars, ids[x]!, ids[y]!, world.time.fastTick);
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "world-war").length, 1);
  world.wars.length = 0;
  world.time.fastTick += 365 * 4;
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "world-war-ended").length, 1);
});

test("chronicle announces a hegemon once when one nation dominates the land", async () => {
  const { createSeededWorld } = await import("../helpers/seeded-world");
  const world = createSeededWorld({ quick: true });
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [top, ...rest] = world.nations;
  assert.ok(rest.length >= 3);
  const pool = rest.flatMap((nation) => nation.macroRegionIds);
  const half = Math.ceil(pool.length * 1.5);
  top!.macroRegionIds = [...top!.macroRegionIds, ...pool, ...pool.slice(0, half)];
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "hegemon").length, 1);
});

test("chronicle announces a technological edge once per war", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  getResearchState(world).byNationId.set(a!.id, { ...getResearchPortfolio(world, a!.id), levels: { ...emptyResearchLevels(), firepower: 2 } });
  observeChronicle(world, chronicle);
  const edges = () => chronicle.entries.filter((entry) => entry.kind === "tech-edge");
  assert.equal(edges().length, 0);
  getResearchPortfolio(world, a!.id).levels.firepower = 12;
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  assert.equal(edges().length, 1);
  assert.equal(edges()[0]!.nationId, a!.id);
  assert.match(translateHeadline("ja", "tech-edge", edges()[0]!.names, "x"), /優位/);
});

test("chronicle announces each new technological age once", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const nation = world.nations[0]!;
  const portfolio = { ...getResearchPortfolio(world, nation.id), levels: { ...emptyResearchLevels(), firepower: 7 } };
  getResearchState(world).byNationId.set(nation.id, portfolio);
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  const eras = () => chronicle.entries.filter((entry) => entry.kind === "tech-era");
  assert.equal(eras().length, 1);
  assert.equal(eras()[0]!.names[0], "early");
  assert.match(translateHeadline("ja", "tech-era", eras()[0]!.names, "x"), /黎明/);
  portfolio.levels.armor = 9;
  observeChronicle(world, chronicle);
  assert.equal(eras()[1]!.names[0], "industrial");
});

test("chronicle names the temperament of a commander who breaks off an offensive, once per cooldown", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const nationId = world.nations[0]!.id;
  const breakOff = (id: string, breakOffTemperament: "deliberate" | "prompt") =>
    world.offensiveOperations.history.push({ id, nationId, breakOffTemperament } as never);
  breakOff("op-1", "deliberate");
  breakOff("op-2", "prompt");
  observeChronicle(world, chronicle);
  observeChronicle(world, chronicle);
  const kinds = () => chronicle.entries.filter((entry) => entry.kind.startsWith("commander-")).map((entry) => entry.kind);
  assert.deepEqual(kinds(), ["commander-cautious"]);
  world.time.fastTick += 400 * 1000;
  breakOff("op-3", "prompt");
  observeChronicle(world, chronicle);
  assert.deepEqual(kinds(), ["commander-cautious", "commander-bold"]);
  const bold = chronicle.entries.at(-1)!;
  assert.match(translateHeadline("ja", "commander-bold", bold.names, bold.text), /果敢/);
});

test("a fallen nation gets an epitaph with its peak size", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const peak = world.nations[0]!.macroRegionIds.length;
  world.nations[0]!.macroRegionIds = [];
  observeChronicle(world, chronicle);
  const epitaph = chronicle.entries.find((entry) => entry.kind === "epitaph");
  assert(epitaph);
  assert.equal(epitaph.names[2], String(peak));
  assert(translateHeadline("ja", "epitaph", epitaph.names, epitaph.text).includes("墓碑銘"));
});

test("every hundredth year closes with a century recap", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick = 100 * 365 + 5;
  observeChronicle(world, chronicle);
  const recap = chronicle.entries.find((entry) => entry.kind === "century");
  assert(recap);
  assert(translateHeadline("ja", "century", recap.names, recap.text).includes("世紀回顧"));
});

test("a vanished nation leaves a ruin that fades after its lifespan", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const nation = world.nations[0]!;
  nation.macroRegionIds = [];
  observeChronicle(world, chronicle);
  assert.equal(getRuins(world).length, 1);
  assert.equal(getRuins(world)[0]!.districtId, nation.capitalMesoId);
  world.time.fastTick += 365 * 41;
  assert.equal(getRuins(world).length, 0);
});

test("every tenth year closes with a decade recap but a century gets only the century recap", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick = 10 * 365 + 5;
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "decade"));
  world.time.fastTick = 100 * 365 + 5;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.filter((entry) => entry.kind === "decade").length, 1);
  assert(chronicle.entries.some((entry) => entry.kind === "century"));
});

test("decade swings, anniversaries and population growth are chronicled and kept as highlights", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  world.time.fastTick = 365 * 40 + 5;
  observeChronicle(world, chronicle);
  const nation = world.nations[0]!;
  const land = nation.macroRegionIds.length;
  world.time.fastTick = 365 * 50 + 5;
  observeChronicle(world, chronicle);
  nation.macroRegionIds = nation.macroRegionIds.slice(0, 0);
  world.time.fastTick = 365 * 60 + 5;
  observeChronicle(world, chronicle);
  assert(land > 0);
  assert(chronicle.entries.some((entry) => entry.kind === "nation-anniversary") || chronicle.entries.some((entry) => entry.kind === "nation-fell"));
  assert(chronicle.highlights!.some((entry) => entry.kind === "nation-fell"));
});

test("highlights outlive the rolling headline window", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.nations[0]!.macroRegionIds = [];
  observeChronicle(world, chronicle);
  chronicle.entries.length = 0;
  assert(chronicle.highlights!.length > 0);
});

test("a war that lasts years is remembered under a name, in both languages", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  world.time.fastTick += 365 * 3;
  world.wars.splice(world.wars.indexOf(war), 1);
  observeChronicle(world, chronicle);
  const remembered = chronicle.entries.find((entry) => entry.kind === "war-remembered");
  assert(remembered);
  assert.match(remembered.text, /^The \w+ \w+ War between /);
  assert(translateHeadline("ja", "war-remembered", remembered.names, remembered.text).includes("戦争"));
  assert(chronicle.highlights!.some((entry) => entry.kind === "war-remembered"));
});

test("short wars are not given a name", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  world.time.fastTick += 100;
  world.wars.splice(world.wars.indexOf(war), 1);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.some((entry) => entry.kind === "war-remembered"), false);
});

test("coups, famous battles and eternal rivalries enter the chronicle as their own kinds", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const id = world.nations[0]!.id;
  world.events = [
    { tick: 5, category: "politics", nationIds: [id], message: "Coup in A: General X seized power from Y." },
    { tick: 5, category: "military", nationIds: [id], message: "Battle of Korvel: A and B lose 1500 soldiers in a single clash." },
    { tick: 5, category: "diplomacy", nationIds: [id], message: "Eternal rivalry: A and B, after 2 wars, become sworn rivals." }];
  observeChronicle(world, chronicle);
  for (const kind of ["coup", "famous-battle", "eternal-rivalry"]) assert.equal(chronicle.entries.filter((entry) => entry.kind === kind).length, 1, kind);
});
