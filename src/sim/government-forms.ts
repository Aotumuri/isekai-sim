// Names each nation's form of government (kingdom, empire, republic, theocracy, federation) from its politics, faith and size.
import { getRecognizedFaith } from "./identity-policy";
import { getNationFaction } from "./factions";
import { isNationActive } from "./nation-active";
import type { NationRuntime } from "./nation-runtime";
import type { WorldState } from "./world-state";

/** Forms of government a nation can take. */
export const GOVERNMENT_FORMS = ["kingdom", "empire", "republic", "theocracy", "federation"] as const;

/** One form of government. */
export type GovernmentForm = (typeof GOVERNMENT_FORMS)[number];

/** Land share above which a monarchy counts as an empire. */
export const EMPIRE_LAND_SHARE = 0.22;

/** English title of the head of state in each form. */
export const HEAD_TITLES: Readonly<Record<GovernmentForm, string>> = {
  kingdom: "Monarch", empire: "Sovereign", republic: "President", theocracy: "Hierarch", federation: "Chancellor",
};

/**
 * Tells whether the head of state of a form is elected rather than inherited.
 *
 * @param form Form of government.
 * @returns True for republics and federations.
 */
export function isElectedForm(form: GovernmentForm): boolean {
  return form === "republic" || form === "federation";
}

/**
 * Determines the form of government of a nation.
 *
 * @param world World to read.
 * @param nation Nation to classify.
 * @returns A federation when its faction has federated, a theocracy under a state faith, an empire for a very large monarchy, otherwise a kingdom or republic.
 */
export function getGovernmentForm(world: WorldState, nation: NationRuntime): GovernmentForm {
  if (getNationFaction(world, nation.id)?.federalSince !== undefined) return "federation";
  if (getRecognizedFaith(nation) !== undefined) return "theocracy";
  if (nation.politics?.system === "monarchy") {
    const total = world.nations.reduce((sum, item) => isNationActive(item) ? sum + item.macroRegionIds.length : sum, 0);
    return total && nation.macroRegionIds.length / total >= EMPIRE_LAND_SHARE ? "empire" : "kingdom";
  }
  return "republic";
}
