/**
 * Scan feedback tones, synthesized with Web Audio: no sound files to load, works offline.
 * Phones only allow audio after the user has touched the page, so call unlockAudio() from a tap.
 */
let ctx: AudioContext | null = null;

export async function unlockAudio(): Promise<boolean> {
  try {
    // iOS Safari: play even when the ringer switch is on silent.
    const session = (navigator as any).audioSession;
    if (session) session.type = 'playback';
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 300))]);
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

// [frequency Hz, start s, duration s] — the familiar scanner sounds.
const TONES = {
  success: { wave: 'sine', gain: 0.5, notes: [[1046, 0, 0.12], [1568, 0.12, 0.25]] },        // rising "ding-ding"
  duplicate: { wave: 'triangle', gain: 0.5, notes: [[880, 0, 0.12], [880, 0.2, 0.12]] },     // two flat beeps
  error: { wave: 'square', gain: 0.18, notes: [[330, 0, 0.18], [196, 0.2, 0.4]] },           // falling buzzer
} as const;

export function playSound(kind: keyof typeof TONES) {
  if (!ctx || ctx.state !== 'running') return;
  const { wave, gain, notes } = TONES[kind];
  const t0 = ctx.currentTime + 0.01;
  for (const [freq, start, dur] of notes) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, t0 + start);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + dur + 0.02);
  }
}
