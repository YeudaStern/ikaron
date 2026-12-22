let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  } catch {
    // Ignore audio errors
  }
}

export const sfx = {
  click(enabled: boolean) {
    if (!enabled) return;
    playTone(540, 0.06, 'triangle', 0.05);
  },
  match(enabled: boolean) {
    if (!enabled) return;
    playTone(523.25, 0.12, 'sine', 0.08, 0);
    playTone(659.25, 0.16, 'sine', 0.08, 0.07);
  },
  miss(enabled: boolean) {
    if (!enabled) return;
    playTone(260, 0.14, 'sawtooth', 0.04, 0);
    playTone(210, 0.18, 'sawtooth', 0.04, 0.08);
  },
  hint(enabled: boolean) {
    if (!enabled) return;
    playTone(740, 0.12, 'sine', 0.06, 0);
    playTone(880, 0.16, 'sine', 0.06, 0.08);
  },
  win(enabled: boolean) {
    if (!enabled) return;
    playTone(523.25, 0.15, 'triangle', 0.09, 0);
    playTone(659.25, 0.15, 'triangle', 0.09, 0.1);
    playTone(783.99, 0.18, 'triangle', 0.09, 0.2);
    playTone(1046.5, 0.35, 'triangle', 0.1, 0.32);
  },
  lose(enabled: boolean) {
    if (!enabled) return;
    playTone(340, 0.18, 'sine', 0.07, 0);
    playTone(290, 0.2, 'sine', 0.07, 0.14);
    playTone(220, 0.3, 'sine', 0.07, 0.28);
  },
};
