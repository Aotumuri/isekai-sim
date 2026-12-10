// Builds the possession deck card that offers diplomatic actions toward the nation clicked on the map.
import { getMapView } from "../render/map-view-state";
import { breakTreaty, getImproveRelationsIssue, getInfluence, getRelation, getTreatyDaysLeft, getTreatyIssue, hasTreaty, improveRelations, proposeTreaty, type DiplomacyIssue } from "../sim/diplomacy";
import { offerPeace } from "../sim/diplomatic-peace";
import { getPlayerWarIssue, getUltimatumIssue, openDiplomaticCrisis, startPlayerWar, type UltimatumIssue } from "../sim/diplomatic-crises";
import { isNationActive } from "../sim/nation-active";
import { getNationName } from "../sim/nation-identity";
import { getPlayerNation } from "../sim/player-nation";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import type { MessageKey } from "./locales/en";

const WAR_ISSUE_KEYS: Readonly<Record<string, MessageKey>> = {
  "invalid-target": "pcIssueInvalid", "already-at-war": "pcIssueAtWar", subject: "pcIssueSubject", truce: "pcIssueTruce",
  "non-aggression": "pcIssueNonAggression", alliance: "pcIssueAlliance", protected: "pcIssueProtected",
};

/** One action button of the target card. */
interface TargetAction {
  /** Label message key. */
  label: MessageKey;
  /** Runs the action against the partner; returns the feedback message key. */
  run: (world: WorldState, actor: NationId, partner: NationId) => MessageKey;
  /** True when the action is destructive and needs a second click. */
  dangerous?: boolean;
  /** Explains why the action would fail right now, or returns undefined when it would work. */
  issue?: (world: WorldState, actor: NationId, partner: NationId) => DiplomacyIssue | UltimatumIssue | undefined;
}

/** Message keys that explain a blocked diplomatic action, by issue code. */
const ISSUE_KEYS: Readonly<Record<string, MessageKey>> = {
  war: "pcWhyWar", exile: "pcWhyExile", already: "pcWhyAlready", subject: "pcWhySubject", outrage: "pcWhyOutrage", crisis: "pcWhyCrisis",
  opinion: "pcWhyOpinion", trust: "pcWhyTrust", influence: "pcWhyInfluence", unavailable: "pcWhyUnavailable",
  protected: "pcWhyProtected", cooldown: "pcWhyCooldown", "no-contact": "pcWhyNoContact", weak: "pcWhyWeak", "no-approach": "pcWhyNoApproach", "other-crisis": "pcWhyOtherCrisis", "at-war": "pcWhyWar",
};

const done = (accepted: boolean): MessageKey => (accepted ? "pcDone" : "pcRefused");

const FRIENDLY_ACTIONS: readonly TargetAction[] = [
  { label: "pcImprove", run: (w, a, p) => done(improveRelations(w, a, p)), issue: (w, a, p) => getImproveRelationsIssue(w, a, p) },
  { label: "pcTradePact", run: (w, a, p) => done(proposeTreaty(w, a, p, "trade")), issue: (w, a, p) => getTreatyIssue(w, a, p, "trade") },
  { label: "pcNonAggression", run: (w, a, p) => done(proposeTreaty(w, a, p, "non-aggression")), issue: (w, a, p) => getTreatyIssue(w, a, p, "non-aggression") },
  { label: "pcAlliance", run: (w, a, p) => done(proposeTreaty(w, a, p, "alliance")), issue: (w, a, p) => getTreatyIssue(w, a, p, "alliance") },
];

const HOSTILE_ACTIONS: readonly TargetAction[] = [
  { label: "pcUltimatum", run: (w, a, p) => done(openDiplomaticCrisis(w, a, p)), dangerous: true, issue: (w, a, p) => getUltimatumIssue(w, a, p) },
  { label: "pcDeclareWar", run: (w, _a, p) => (startPlayerWar(w, p) ? "pcWarDeclared" : "pcRefused"), dangerous: true },
];

/**
 * Attaches the diplomacy card, which acts on the nation selected on the map.
 *
 * @param host Element the card is appended to.
 * @param world World the actions change.
 * @param openNegotiations Opens the peace terms view for the selected war.
 * @returns A function that refreshes the card.
 */
export function attachPossessionTargetCard(host: HTMLElement, world: WorldState, openNegotiations: () => void): () => void {
  const card = document.createElement("section");
  card.className = "possession-card";
  card.innerHTML = `<h3 data-title></h3><strong data-name></strong><p data-relations></p><p class="possession-hint" data-influence></p><div class="possession-actions" data-actions></div><ul class="possession-why" data-why></ul><p data-note></p><p role="status" data-status></p>`;
  host.append(card);
  const q = (selector: string) => card.querySelector<HTMLElement>(selector)!;
  let key = "";
  let shownIdentity = "";
  let armedLabel: MessageKey | null = null;
  let status = "";

  const addButton = (parent: HTMLElement, label: MessageKey, onClick: () => void, options: { disabled?: boolean; danger?: boolean } = {}) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = tr(label);
    button.disabled = options.disabled === true;
    if (options.danger) button.classList.add("possession-danger");
    button.onclick = onClick;
    parent.append(button);
  };

  const explainIssue = (label: MessageKey, found: DiplomacyIssue | UltimatumIssue): string => {
    const key = ISSUE_KEYS[found.code] ?? "pcWhyUnavailable";
    return tr(key, tr(label), "need" in found ? found.need ?? 0 : 0, "have" in found ? found.have ?? 0 : 0, "days" in found ? found.days ?? 0 : 0);
  };

  const explainWarIssue = (actor: NationId, partner: NationId, issue: string): string => {
    if (issue === "truce") return tr("pcIssueTruceDays", getTreatyDaysLeft(world, actor, partner, "truce"));
    return tr(WAR_ISSUE_KEYS[issue] ?? "pcRefused");
  };

  const render = (actor: NationId, partner: NationId | undefined) => {
    q("[data-title]").textContent = tr("pcTargetTitle");
    const actions = q("[data-actions]");
    actions.replaceChildren();
    q("[data-note]").textContent = "";
    q("[data-why]").replaceChildren();
    q("[data-influence]").textContent = "";
    if (!partner) {
      q("[data-name]").textContent = "";
      q("[data-relations]").textContent = tr("pcTargetNone");
      q("[data-status]").textContent = "";
      return;
    }
    q("[data-name]").textContent = getNationName(world, partner);
    const relation = getRelation(world, actor, partner, true);
    const bonds = [hasTreaty(world, actor, partner, "alliance", true) ? tr("pcAlliance") : "", hasTreaty(world, actor, partner, "non-aggression", true) ? tr("pcNonAggression") : ""].filter(Boolean);
    q("[data-relations]").textContent = tr("pcRelations", `${Math.round(relation.opinion)}${bonds.length ? ` · ${bonds.join(" · ")}` : ""}`);
    const issue = getPlayerWarIssue(world, partner);
    const blocked = (action: TargetAction) => action.issue?.(world, actor, partner);
    const reasons = [...FRIENDLY_ACTIONS, ...HOSTILE_ACTIONS.filter((action) => action.label === "pcUltimatum")].flatMap((action) => {
      const found = issue === "already-at-war" ? undefined : blocked(action);
      return found ? [explainIssue(action.label, found)] : [];
    });
    q("[data-why]").replaceChildren(...reasons.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    q("[data-influence]").textContent = tr("pcInfluenceLine", Math.floor(getInfluence(world, actor, true)));
    const run = (action: TargetAction) => {
      if (action.dangerous && armedLabel !== action.label) { armedLabel = action.label; key = ""; return; }
      armedLabel = null;
      status = tr(action.run(world, actor, partner));
      key = "";
    };
    if (issue === "already-at-war") {
      addButton(actions, "pcProposePeace", () => {
        status = tr(offerPeace(world, actor, partner) ? (getPlayerWarIssue(world, partner) === "already-at-war" ? "pcPeaceSent" : "pcPeaceAccepted") : "pcPeaceRefused");
        key = "";
      });
      addButton(actions, "pcPeaceTerms", openNegotiations);
    } else {
      for (const action of FRIENDLY_ACTIONS) addButton(actions, action.label, () => run(action), { disabled: !!blocked(action) });
      if (hasTreaty(world, actor, partner, "non-aggression", true)) addButton(actions, "pcEndNonAggression", () => { status = tr(done(breakTreaty(world, actor, partner, "non-aggression"))); key = ""; });
      if (hasTreaty(world, actor, partner, "alliance", true)) addButton(actions, "pcEndAlliance", () => { status = tr(done(breakTreaty(world, actor, partner, "alliance"))); key = ""; });
      for (const action of HOSTILE_ACTIONS) {
        const confirming = armedLabel === action.label;
        const disabled = action.label === "pcDeclareWar" ? !!issue : !!blocked(action);
        addButton(actions, confirming && action.label === "pcDeclareWar" ? "pcConfirmWar" : action.label, () => run(action), { danger: true, disabled });
      }
      if (issue) q("[data-note]").textContent = explainWarIssue(actor, partner, issue);
    }
    q("[data-status]").textContent = status;
  };

  return () => {
    const actor = getPlayerNation(world)?.nationId;
    const view = getMapView(world);
    const partner = view.targetNationId && world.nations.some((nation) => nation.id === view.targetNationId && isNationActive(nation)) ? view.targetNationId : undefined;
    if (!actor) return;
    const issue = partner ? getPlayerWarIssue(world, partner) : "";
    const relationKey = partner ? `${Math.round(getRelation(world, actor, partner, true).opinion)}:${Math.floor(getInfluence(world, actor, true))}:${getTreatyDaysLeft(world, actor, partner, "truce")}` : "";
    const next = `${actor}:${partner ?? ""}:${issue}:${relationKey}:${armedLabel ?? ""}:${tr("pcTargetTitle")}`;
    if (next === key) return;
    const identity = `${actor}:${partner ?? ""}`;
    if (identity !== shownIdentity) { shownIdentity = identity; armedLabel = null; status = ""; }
    key = next;
    card.hidden = !partner;
    render(actor, partner);
  };
}
