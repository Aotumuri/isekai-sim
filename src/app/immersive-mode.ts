// Lets the viewer hide every overlay so the map can be admired without distraction.
import type { Renderer } from "../render/renderer";
import { detectUiLanguage, translateMessage } from "./i18n";

const IMMERSIVE_CLASS = "immersive";

/**
 * Attaches a toggle (button and H key) that hides all panels, controls, and the pixi HUD.
 *
 * @param host Element that receives the toggle button.
 * @param renderer Renderer whose HUD layer is hidden with the panels.
 * @returns A function that reports whether immersive mode is on.
 */
export function attachImmersiveMode(host: HTMLElement, renderer: Renderer): () => boolean {
  const language = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "immersive-toggle";
  let isImmersive = false;
  const apply = (): void => {
    document.body.classList.toggle(IMMERSIVE_CLASS, isImmersive);
    renderer.uiContainer.visible = !isImmersive;
    button.textContent = translateMessage(language, isImmersive ? "immersiveOff" : "immersiveOn");
  };
  button.addEventListener("click", () => { isImmersive = !isImmersive; apply(); });
  window.addEventListener("keydown", (event) => {
    if (event.code !== "KeyH" || event.repeat) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea"))) return;
    isImmersive = !isImmersive;
    apply();
  });
  host.append(button);
  apply();
  return () => isImmersive;
}
