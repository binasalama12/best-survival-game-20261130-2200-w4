// audio.js — a tiny WebAudio synth for game feedback sounds.
// The context is created lazily on the first user gesture; every call is
// wrapped so a missing or blocked audio stack stays completely silent.

let audioCtx = null;
let muted = false;

export function ensureAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  } catch {
    audioCtx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function playTone(freqFrom, freqTo, duration, type, volume) {
  try {
    if (!audioCtx || muted) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + duration);
  } catch {
    // Sound is decoration only; never let it break the game.
  }
}

export function playChop() {
  playTone(220, 90, 0.09, "square", 0.12);
}

export function playPickup() {
  playTone(520, 880, 0.12, "sine", 0.14);
}

export function playHit() {
  playTone(160, 60, 0.14, "sawtooth", 0.16);
}

export function playEat() {
  playTone(300, 520, 0.16, "triangle", 0.14);
}

export function playBuild() {
  playTone(180, 340, 0.2, "triangle", 0.15);
}

export function playSting() {
  playTone(900, 300, 0.18, "sawtooth", 0.13);
}
