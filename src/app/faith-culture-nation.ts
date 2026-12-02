// Renders the faith, culture and great people of one nation for the politics drawer.
import { getLivingGreatPeople } from "../sim/great-people";
import { dominantGroup, getRegionalPopulations, POPULATION_GROUPS } from "../sim/regional-population";
import { getStateReligion } from "../sim/religions";
import { getOwnerByMesoId } from "../sim/world-cache";
import type { NationRuntime } from "../sim/nation-runtime";
import type { WorldState } from "../sim/world-state";
import { tr, type MessageKey } from "./i18n";

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
const KIND_KEYS: Readonly<Record<string, MessageKey>> = { scholar: "fcScholar", artist: "fcArtist", general: "fcGeneral", prophet: "fcProphet" };

/**
 * Builds the faith and culture section of a nation's politics drawer.
 *
 * @param world World to read.
 * @param nation Nation shown.
 * @returns HTML, or an empty string before the first yearly review has created religions.
 */
export function renderFaithCulture(world: WorldState, nation: NationRuntime): string {
  const religions = world.religions;
  if (!religions) return "";
  const populations = getRegionalPopulations(world);
  const faithCounts = new Map<string, number>(), cultureCounts = POPULATION_GROUPS.culture.map(() => 0);
  let districts = 0;
  for (const [id, owner] of getOwnerByMesoId(world)) {
    if (owner !== nation.id) continue;
    districts += 1;
    const religionId = religions.district.get(id), population = populations.get(id);
    if (religionId) faithCounts.set(religionId, (faithCounts.get(religionId) ?? 0) + 1);
    if (population) cultureCounts[dominantGroup(population.culture)]! += 1;
  }
  if (!districts) return "";
  const stateFaith = getStateReligion(world, nation.id);
  const faiths = [...faithCounts].sort((a, b) => b[1] - a[1]).map(([id, count]) => `${esc(religions.byId.get(id)?.name ?? id)} ${count}`).join(" · ");
  const cultures = cultureCounts.map((count, index) => ({ count, name: POPULATION_GROUPS.culture[index]! })).filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count).map(({ name, count }) => `${esc(name)} ${count}`).join(" · ");
  const people = getLivingGreatPeople(world, nation.id).map((person) => `${esc(person.name)} (${tr(KIND_KEYS[person.kind]!)})`).join(", ");
  return `<h2>${tr("fcTitle")}</h2><p><strong>${tr("fcStateFaith")}</strong> · ${esc(stateFaith?.name ?? "-")}</p><p>${tr("fcReligions")}: ${faiths}</p><p>${tr("fcCultures")}: ${cultures}</p><p>${tr("fcPeople")}: ${people || tr("fcNoPeople")}</p>`;
}
