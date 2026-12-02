// Plays a short soft chime so major headlines can be noticed without watching the screen.

let audioContext: AudioContext | undefined;

/**
 * Plays a two-note chime; does nothing when the browser has no Web Audio support.
 *
 * @param urgent True for a lower, longer tone used for grave headlines such as war.
 */
export function playChime(urgent: boolean): void {
  const Context = typeof window === "undefined" ? undefined : window.AudioContext;
  if (!Context) return;
  audioContext ??= new Context();
  const context = audioContext;
  void context.resume();
  const notes = urgent ? [330, 247] : [523, 659];
  notes.forEach((frequency, index) => {
    const start = context.currentTime + index * 0.18;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.55);
  });
}
