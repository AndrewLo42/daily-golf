// Tiny synthesized sounds, no audio files needed.

let ac: AudioContext | null = null;

/** Browsers only allow audio after a tap, so call this from a touch handler. */
export function unlockAudio() {
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
  } catch {
    ac = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export const sfx = {
  putt: (power: number) => tone(260 + power * 120, 0.09, 'triangle', 0.25),
  wall: (strength: number) => tone(140, 0.05, 'square', Math.min(0.12, strength / 3000)),
  bumper: () => tone(520, 0.12, 'sine', 0.18),
  sand: () => tone(90, 0.12, 'sawtooth', 0.04),
  splash: () => {
    tone(400, 0.25, 'sine', 0.15);
    tone(180, 0.35, 'sine', 0.12, 0.05);
  },
  sink: () => {
    tone(523, 0.12, 'triangle', 0.22);
    tone(659, 0.12, 'triangle', 0.22, 0.1);
    tone(784, 0.25, 'triangle', 0.22, 0.2);
  },
};

export function buzz(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Not supported (e.g. iPhone Safari): no vibration, no problem.
  }
}
