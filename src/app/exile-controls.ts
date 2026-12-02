import { tr } from "./i18n";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { getNationName } from "../sim/nation-identity";
import { getMapView, selectMapNation, setMapMode } from "../render/map-view-state";
const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

export function attachExileControls(root: HTMLElement, world: WorldState, selected: () => NationId,
  choose: (id: NationId) => void): { update: () => void } {
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-exile-nation]"); if (!button) return;
    event.stopPropagation(); const id = button.dataset.exileNation as NationId;
    choose(id);
    if (button.dataset.exileAction === "claims") {
      selectMapNation(world, id); setMapMode(world, "claims"); getMapView(world).revision++;
    }
  });
  return { update: () => {
    const id = selected(), record = world.exileGovernments?.byNationId.get(id);
    const hosted = [...(world.exileGovernments?.byNationId.values() ?? [])].filter((item) => item.status === "exiled" && item.hostId === id);
    const n = (value: NationId) => esc(getNationName(world, value));
    root.innerHTML = `${record ? `<article class="society-country society-exile"><strong>${record.status === "exiled" ? tr("exGovExiled") : record.status === "restored" ? tr("exGovRestored") : tr("exGovDissolved")}</strong>
      <small>${tr("exDetails", n(record.hostId), record.homelandIds.length, record.restoredDistricts)}<br>
      ${tr("exForces", world.units.filter((unit) => unit.exileOriginId === id).length, record.reserveUnits.length)}</small>
      <p class="society-note">${record.status === "exiled" ? tr("exNoteExiled") : record.status === "restored" ? tr("exNoteRestored") : tr("exNoteDissolved")}</p>
      <button type="button" data-exile-nation="${esc(id)}" data-exile-action="claims">${tr("exViewClaims")}</button></article>` : ""}
      ${hosted.length ? `<details open><summary>${tr("exHosted", hosted.length)}</summary>${hosted.map((item) => `<p>${tr("exEvacuated", n(item.nationId), item.evacuatedUnits)}<button type="button" data-exile-nation="${esc(item.nationId)}">${tr("exInspect")}</button></p>`).join("")}</details>` : ""}`;
  } };
}
