// Builds the possession deck card that offers diplomatic actions toward the nation clicked on the map.
import { getMapView } from "../render/map-view-state";
import { breakTreaty, getRelation, hasTreaty, improveRelations, proposeTreaty } from "../sim/diplomacy";
import { offerPeace } from "../sim/diplomatic-peace";
import { getPlayerWarIssue, openDiplomaticCrisis, startPlayerWar } from "../sim/diplomatic-crises";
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
}

const done = (accepted: boolean): MessageKey => (accepted ? "pcDone" : "pcRefused");

const FRIENDLY_ACTIONS: readonly TargetAction[] = [
  { label: "pcImprove", run: (w, a, p) => done(improveRelations(w, a, p)) },
  { label: "pcTradePact", run: (w, a, p) => done(proposeTreaty(w, a, p, "trade")) },
  { label: "pcNonAggression", run: (w, a, p) => done(proposeTreaty(w, a, p, "non-aggression")) },
  { label: "pcAlliance", run: (w, a, p) => done(proposeTreaty(w, a, p, "alliance")) },
];

const HOSTILE_ACTIONS: readonly TargetAction[] = [
  { label: "pcUltimatum", run: (w, a, p) => done(openDiplomaticCrisis(w, a, p)), dangerous: true },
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
  card.innerHTML = `<h3 data-title></h3><strong data-name></strong><p data-relations></p><div class="possession-actions" data-actions></div><p data-note></p><p role="status" data-status></p>`;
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

  const render = (actor: NationId, partner: NationId | undefined) => {
    q("[data-title]").textContent = tr("pcTargetTitle");
    const actions = q("[data-actions]");
    actions.replaceChildren();
    q("[data-note]").textContent = "";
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
      for (const action of FRIENDLY_ACTIONS) addButton(actions, action.label, () => run(action));
      if (hasTreaty(world, actor, partner, "non-aggression", true)) addButton(actions, "pcEndNonAggression", () => { status = tr(done(breakTreaty(world, actor, partner, "non-aggression"))); key = ""; });
      if (hasTreaty(world, actor, partner, "alliance", true)) addButton(actions, "pcEndAlliance", () => { status = tr(done(breakTreaty(world, actor, partner, "alliance"))); key = ""; });
      for (const action of HOSTILE_ACTIONS) {
        const confirming = armedLabel === action.label;
        const disabled = action.label === "pcDeclareWar" && !!issue;
        addButton(actions, confirming && action.label === "pcDeclareWar" ? "pcConfirmWar" : action.label, () => run(action), { danger: true, disabled });
      }
      if (issue) q("[data-note]").textContent = tr(WAR_ISSUE_KEYS[issue] ?? "pcRefused");
    }
    q("[data-status]").textContent = status;
  };

  return () => {
    const actor = getPlayerNation(world)?.nationId;
    const view = getMapView(world);
    const partner = view.targetNationId && world.nations.some((nation) => nation.id === view.targetNationId && isNationActive(nation)) ? view.targetNationId : undefined;
    if (!actor) return;
    const issue = partner ? getPlayerWarIssue(world, partner) : "";
    const next = `${actor}:${partner ?? ""}:${issue}:${armedLabel ?? ""}:${tr("pcTargetTitle")}`;
    if (next === key) return;
    const identity = `${actor}:${partner ?? ""}`;
    if (identity !== shownIdentity) { shownIdentity = identity; armedLabel = null; status = ""; }
    key = next;
    card.hidden = !partner;
    render(actor, partner);
  };
}
