// Adds the spectator presentation switches to the map display settings and applies them as body classes.
import { loadPreference, savePreference } from "./ui-preferences";
import { tr, type MessageKey } from "./i18n";
import { getOverlayOffClass, type OverlayKey } from "../render/overlay-flags";

/** Body class present while the front-line animation is switched off. */
export const FRONT_PULSE_OFF_CLASS = "front-pulse-off";

/** Body class present while title cards are switched off. */
export const TITLE_CARDS_OFF_CLASS = "title-cards-off";
/** Body class present while the slowdown during title cards is switched off. */
export const CARD_SLOW_OFF_CLASS = "card-slow-off";

/** Body class present while the idle show may hide the panels. */
export const IDLE_IMMERSIVE_CLASS = "idle-immersive-on";

/** Body class present while the idle auto-start of the cinematic camera is allowed. */
export const IDLE_CINEMA_CLASS = "idle-cinema-on";

/**
 * Appends a saved on/off switch to the display settings; the body carries `className` while it is off (or on, with `classWhenOn`).
 *
 * @param details The display settings element of the map controls.
 * @param key Preference name.
 * @param label Message key of the switch label.
 * @param className Body class toggled by the switch.
 * @param fallback Initial state when nothing is saved.
 * @param classWhenOn Sets the class while the switch is on instead of while it is off.
 */
function addBodyClassSwitch(details: HTMLElement, key: string, label: MessageKey, className: string, fallback = true, classWhenOn = false): void {
  const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: loadPreference(key, fallback) });
  const apply = () => document.body.classList.toggle(className, classWhenOn ? box.checked : !box.checked);
  box.addEventListener("change", () => { savePreference(key, box.checked); apply(); });
  apply();
  const wrapper = document.createElement("label");
  wrapper.append(box, tr(label));
  details.append(wrapper);
}

/**
 * Adds the spectator switches (front-line animation) to the display settings.
 *
 * @param controls The map controls element that contains the display settings.
 */
export function attachSpectatorOptions(controls: HTMLElement): void {
  const details = controls.querySelector<HTMLElement>(".map-display-options");
  if (!details) return;
  addBodyClassSwitch(details, "frontPulse", "optFrontPulse", FRONT_PULSE_OFF_CLASS);
  const overlayLabels: ReadonlyArray<[OverlayKey, MessageKey]> = [["tradeLines", "optOverlayTrade"], ["capitalTrail", "optOverlayCapitals"], ["armsLines", "optOverlayArms"], ["allianceLines", "optOverlayAlliance"],
    ["battleMarks", "optOverlayBattles"], ["eventMarks", "optOverlayEvents"], ["peakGhosts", "optOverlayPeak"], ["unrestRings", "optOverlayUnrest"], ["publicWorks", "optOverlayWorks"]];
  for (const [overlay, label] of overlayLabels) addBodyClassSwitch(details, `overlay-${overlay}`, label, getOverlayOffClass(overlay), overlay !== "publicWorks");
  addBodyClassSwitch(details, "titleCards", "optTitleCards", TITLE_CARDS_OFF_CLASS);
  addBodyClassSwitch(details, "cardSlow", "optCardSlow", CARD_SLOW_OFF_CLASS);
  addBodyClassSwitch(details, "idleImmersive", "optIdleImmersive", IDLE_IMMERSIVE_CLASS, true, true);
  addBodyClassSwitch(details, "idleCinema", "optIdleCinema", IDLE_CINEMA_CLASS, true, true);
}
