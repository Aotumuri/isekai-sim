// Adds the spectator presentation switches to the map display settings and applies them as body classes.
import { loadPreference, savePreference } from "./ui-preferences";
import { tr, type MessageKey } from "./i18n";

/** Body class present while the front-line animation is switched off. */
export const FRONT_PULSE_OFF_CLASS = "front-pulse-off";

/**
 * Appends a saved on/off switch to the display settings; the body carries `offClass` while it is off.
 *
 * @param details The display settings element of the map controls.
 * @param key Preference name.
 * @param label Message key of the switch label.
 * @param offClass Body class set while the switch is off.
 */
function addBodyClassSwitch(details: HTMLElement, key: string, label: MessageKey, offClass: string): void {
  const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: loadPreference(key, true) });
  const apply = () => document.body.classList.toggle(offClass, !box.checked);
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
  if (details) addBodyClassSwitch(details, "frontPulse", "optFrontPulse", FRONT_PULSE_OFF_CLASS);
}
