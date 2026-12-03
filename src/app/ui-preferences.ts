// Remembers on/off UI preferences across page reloads using localStorage.

const PREFIX = "isekai-sim.pref.";

/**
 * Reads a saved boolean preference.
 *
 * @param key Preference name.
 * @param fallback Value used when nothing is saved or storage is unavailable.
 * @returns The saved or fallback value.
 */
export function loadPreference(key: string, fallback: boolean): boolean {
  try {
    const value = globalThis.localStorage?.getItem(PREFIX + key);
    return value === null || value === undefined ? fallback : value === "1";
  } catch {
    return fallback;
  }
}

/**
 * Saves a boolean preference; failures such as blocked storage are ignored.
 *
 * @param key Preference name.
 * @param value Value to save.
 */
export function savePreference(key: string, value: boolean): void {
  try {
    globalThis.localStorage?.setItem(PREFIX + key, value ? "1" : "0");
  } catch {
    // Storage may be unavailable; the preference then lasts for this page only.
  }
}

/**
 * Binds a checkbox to a saved preference: restores its state now and saves every change.
 *
 * @param box Checkbox to bind.
 * @param key Preference name.
 * @param fallback Initial state when nothing is saved.
 */
export function bindCheckboxPreference(box: HTMLInputElement, key: string, fallback = false): void {
  box.checked = loadPreference(key, fallback);
  box.addEventListener("change", () => savePreference(key, box.checked));
}

/**
 * Reads a saved choice preference restricted to a known set of values.
 *
 * @param key Preference name.
 * @param allowed Accepted values.
 * @param fallback Value used when nothing valid is saved or storage is unavailable.
 * @returns The saved value when it is allowed, otherwise the fallback.
 */
export function loadChoicePreference<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = globalThis.localStorage?.getItem(PREFIX + key);
    return allowed.find((item) => item === value) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Saves a choice preference; failures such as blocked storage are ignored.
 *
 * @param key Preference name.
 * @param value Value to save.
 */
export function saveChoicePreference(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(PREFIX + key, value);
  } catch {
    // Storage may be unavailable; the preference then lasts for this page only.
  }
}
