import { tr } from "./i18n";
import { DEFAULT_TRUCE_DAYS } from "../sim/diplomatic-time";
import { DAYS_PER_YEAR, remainingDaysUntilSlowTick } from "../sim/time";
import { getNationName } from "../sim/nation-identity";
import { getConferenceWars, openPeaceConference, respondToPeaceConference } from "../sim/peace-conference";
import type { WorldState } from "../sim/world-state";
import type { NationId } from "../worldgen/nation";

export function attachPeaceConferenceControls(root: HTMLElement, world: WorldState,
  selected: () => NationId, partner: () => NationId, feedback: (message: string) => void) {
  root.innerHTML = `<h2>${tr("pcTitle")}</h2><p class="society-note" data-conference-status></p>
    <div class="society-actions"><button type="button" data-conference-action="open">${tr("pcInvite")}</button>
    <button type="button" data-conference-action="accept">${tr("pcConsent")}</button>
    <button type="button" data-conference-action="decline">${tr("pcDecline")}</button></div>`;
  const status = root.querySelector<HTMLElement>("[data-conference-status]")!;
  const button = (name: string) => root.querySelector<HTMLButtonElement>(`[data-conference-action="${name}"]`)!;
  let activeId: number | undefined;

  function update(): void {
    const id = selected(), target = partner();
    const conferences = world.peaceConferences?.filter((item) => item.participants.includes(id)) ?? [];
    const active = conferences.find((item) => item.participants.includes(target)) ?? conferences[0];
    const wars = active ? [] : getConferenceWars(world, id, target);
    activeId = active?.id;
    root.hidden = !active && wars.length < 2;
    if (root.hidden) return;
    button("open").hidden = !!active;
    button("accept").hidden = button("decline").hidden = !active;
    button("accept").disabled = !!active?.approvals.has(id);
    const name = (nation: NationId) => getNationName(world, nation);
    const invited = [...new Set(wars.flatMap((war) => [war.nationAId, war.nationBId]))];
    status.textContent = active
      ? tr("pcStatusActive", active.wars.length, remainingDaysUntilSlowTick(world.time.fastTick, active.expiresAt), active.participants.map((nation) =>
        `${name(nation)} (${active.approvals.has(nation) ? tr("pcConsented") : tr("pcPending")})`).join(", "), DEFAULT_TRUCE_DAYS / DAYS_PER_YEAR)
      : tr("pcStatusInvite", invited.map(name).join(", "), wars.length);
  }

  button("open").addEventListener("click", () => {
    feedback(openPeaceConference(world, selected(), partner()) ? tr("pcFbInvited") : tr("pcFbCannot"));
    update();
  });
  for (const [action, accept] of [["accept", true], ["decline", false]] as const) button(action).addEventListener("click", () => {
    if (activeId === undefined) return;
    const accepted = respondToPeaceConference(world, activeId, selected(), accept);
    const stillOpen = world.peaceConferences?.some((item) => item.id === activeId);
    feedback(accepted ? accept ? stillOpen ? tr("pcFbConsent") : tr("pcFbSigned") : tr("pcFbDeclined") : tr("pcFbGone"));
    update();
  });
  return { update };
}
