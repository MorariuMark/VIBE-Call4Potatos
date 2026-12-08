/**
 * Lightweight procedural Web Audio synthesizer for Whack-a-Mole sound effects.
 */
export class WhackAMoleSound {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationS: number,
    type: OscillatorType,
    gainPeak: number,
    delayS = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delayS;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + durationS);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationS);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + durationS + 0.02);
    } catch {
      // Ignore audio failures on restricted browsers
    }
  }

  playCountdownBeep(finalGo = false): void {
    if (finalGo) {
      this.playTone(660, 880, 0.18, 'triangle', 0.16);
    } else {
      this.playTone(440, 420, 0.12, 'triangle', 0.12);
    }
  }

  playMolePop(): void {
    this.playTone(220, 520, 0.08, 'sine', 0.08);
  }

  playHammerSwing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const len = Math.floor(ctx.sampleRate * 0.07);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      const gain = ctx.createGain();
      gain.gain.value = 0.12;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore audio failures
    }
  }

  playMoleBonk(isGolden: boolean, combo: number): void {
    const comboBoost = Math.min(260, combo * 24);
    // Woody cartoon mallet bonk
    this.playTone(210, 72, 0.11, 'triangle', 0.24);
    this.playTone(480 + comboBoost, 760 + comboBoost, 0.09, 'sine', 0.14, 0.02);
    if (isGolden) {
      this.playTone(880, 1320, 0.15, 'triangle', 0.16, 0.05);
      this.playTone(1174, 1568, 0.16, 'sine', 0.14, 0.11);
    }
  }

  playMissThud(): void {
    this.playTone(135, 58, 0.09, 'sine', 0.12);
  }

  playRoundEnd(): void {
    this.playTone(523, 523, 0.12, 'triangle', 0.14, 0);
    this.playTone(659, 659, 0.12, 'triangle', 0.14, 0.11);
    this.playTone(784, 1046, 0.26, 'triangle', 0.16, 0.22);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
