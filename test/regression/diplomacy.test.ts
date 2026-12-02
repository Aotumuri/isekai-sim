import assert from "node:assert/strict";
import test from "node:test";
import { breakTreaty, countResearchPartners, getDiplomacyState, getInfluence, getRelation, hasTreaty,
  findHegemon, improveRelations, isDiplomaticallyProtected, proposeTreaty, updateDiplomaticRelations } from "../../src/sim/diplomacy";
import { declareWar } from "../../src/sim/war-state";
import { createFixedSocietyWorld } from "../helpers/fixed-society-world";
import { createSocietyWorld } from "../helpers/society-world";

function friendlyWorld() {
  const world = createSocietyWorld();
  const [a, b] = world.nations.slice(0, 2).map((nation) => nation.id);
  const relation = getRelation(world, a!, b!);
  relation.opinion = 80; relation.trust = 80;
  getDiplomacyState(world).influenceByNationId.set(a!, 100);
  return { world, a: a!, b: b!, relation };
}

test("treaties require consent and influence and expire at their deadline", () => {
  const { world, a, b, relation } = friendlyWorld();
  relation.opinion = -20;
  assert.equal(proposeTreaty(world, a, b, "alliance"), false);
  assert.equal(getInfluence(world, a), 100);
  relation.opinion = 80;
  assert(proposeTreaty(world, a, b, "alliance"));
  assert.equal(getInfluence(world, a), 80);
  assert(isDiplomaticallyProtected(world, a, b));
  assert.equal(proposeTreaty(world, b, a, "alliance"), false);
  world.time.slowTick = relation.treaties[0]!.expiresAtSlowTick;
  assert.equal(hasTreaty(world, b, a, "alliance"), false);
});

test("breaking a treaty damages trust and creates a diplomatic cooling period", () => {
  const { world, a, b, relation } = friendlyWorld();
  assert(proposeTreaty(world, a, b, "trade"));
  const trust = relation.trust;
  assert(breakTreaty(world, a, b, "trade"));
  assert(relation.trust < trust);
  assert(relation.grievance > 0);
  assert(relation.cooldownUntilSlowTick > world.time.slowTick);
  assert.equal(hasTreaty(world, a, b, "trade"), false);
});

test("new partners demand more trust after a treaty breach, then relax as it ages", () => {
  const world = createFixedSocietyWorld();
  const [a, b, c] = world.nations.map(({ id }) => id);
  assert(a && b && c);
  Object.assign(getRelation(world, a, b), { opinion: 80, trust: 80 });
  getDiplomacyState(world).influenceByNationId.set(c, 50);
  assert(proposeTreaty(world, a, b, "alliance"));
  assert(breakTreaty(world, a, b, "alliance"));
  const newcomer = getRelation(world, a, c);
  Object.assign(newcomer, { opinion: 80, trust: 62 });
  const influence = getInfluence(world, c);
  assert(!proposeTreaty(world, c, a, "alliance"));
  assert.equal(getInfluence(world, c), influence);
  assert(proposeTreaty(world, c, a, "non-aggression"));
  newcomer.trust = 62;
  world.time.slowTick = 600;
  assert(proposeTreaty(world, c, a, "alliance"));
});

test("diplomatic missions cannot improve wartime relations or spend nonexistent influence", () => {
  const { world, a, b, relation } = friendlyWorld();
  relation.opinion = 0;
  assert(improveRelations(world, a, b));
  assert.equal(relation.opinion, 10);
  getDiplomacyState(world).influenceByNationId.set(a, 0);
  assert.equal(improveRelations(world, a, b), false);
  declareWar(world.wars, a, b, 0);
  assert.equal(proposeTreaty(world, a, b, "non-aggression"), false);
});

test("relation evaluation is bounded, idempotent within an interval and removes extinct partners", () => {
  const { world, a, b } = friendlyWorld();
  updateDiplomaticRelations(world);
  const count = getDiplomacyState(world).treatiesSigned;
  updateDiplomaticRelations(world);
  assert.equal(getDiplomacyState(world).treatiesSigned, count);
  world.nations.find((nation) => nation.id === b)!.macroRegionIds = [];
  world.time.slowTick += 10;
  updateDiplomaticRelations(world);
  assert.equal([...getDiplomacyState(world).relations.values()].some((relation) =>
    relation.nationAId === b || relation.nationBId === b), false);
  assert.equal(world.nations.find((nation) => nation.id === a)!.macroRegionIds.length > 0, true);
});

test("a research pact counts as a partner until it expires", () => {
  const { world, a, b, relation } = friendlyWorld();
  assert.equal(countResearchPartners(world, a), 0);
  assert(proposeTreaty(world, a, b, "research"));
  assert.equal(countResearchPartners(world, a), 1);
  assert.equal(countResearchPartners(world, b), 1);
  world.time.slowTick = relation.treaties[0]!.expiresAtSlowTick;
  assert.equal(countResearchPartners(world, a), 0);
});

test("re-signing a treaty after it expired never duplicates the treaty type", () => {
  const { world, a, b, relation } = friendlyWorld();
  assert(proposeTreaty(world, a, b, "trade"));
  world.time.slowTick = relation.treaties[0]!.expiresAtSlowTick;
  assert(proposeTreaty(world, a, b, "trade"));
  assert.equal(relation.treaties.filter((treaty) => treaty.type === "trade").length, 1);
});

test("a royal marriage needs two monarchies and calms their tension", () => {
  const { world, a, b, relation } = friendlyWorld();
  const [first, second] = [a, b].map((id) => world.nations.find((nation) => nation.id === id)!);
  assert.equal(proposeTreaty(world, a, b, "dynastic"), false);
  for (const nation of [first!, second!]) nation.politics = { system: "monarchy" } as never;
  assert(proposeTreaty(world, a, b, "dynastic"));
  assert(hasTreaty(world, a, b, "dynastic"));
  relation.tension = 50;
  world.time.slowTick += 1;
  updateDiplomaticRelations(world);
  assert(relation.tension < 50);
});

test("cultural exchange speeds the fading of grievance", () => {
  const withTreaty = friendlyWorld(), without = friendlyWorld();
  assert(proposeTreaty(withTreaty.world, withTreaty.a, withTreaty.b, "cultural"));
  for (const scene of [withTreaty, without]) {
    scene.relation.grievance = 30;
    scene.world.time.slowTick += 1;
    updateDiplomaticRelations(scene.world);
  }
  assert(withTreaty.relation.grievance < without.relation.grievance);
});

test("a dominant nation is detected as hegemon only with enough nations and land share", () => {
  const { world } = friendlyWorld();
  const nations = world.nations;
  const fake = (count: number) => ({ id: "x", macroRegionIds: new Array(count).fill(0) }) as never;
  assert.equal(findHegemon([fake(5), fake(1), fake(1)]), null, "needs at least four nations");
  assert.equal(findHegemon([fake(5), fake(2), fake(2), fake(2)]), "x");
  assert.equal(findHegemon([fake(2), fake(2), fake(2), fake(2)]), null);
  assert.ok(nations.length > 0);
});
