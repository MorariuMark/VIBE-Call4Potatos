/**
 * Lightweight procedural Web Audio synthesizer for Farm Memory sound effects.
 */
export class FarmMemorySound {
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

  playCardFlip(): void {
    this.playTone(320, 560, 0.08, 'triangle', 0.11);
  }

  playMatchSuccess(streak: number): void {
    const boost = Math.min(220, Math.max(0, streak - 1) * 40);
    this.playTone(523 + boost, 659 + boost, 0.11, 'triangle', 0.15, 0);
    this.playTone(784 + boost, 1046 + boost, 0.16, 'sine', 0.16, 0.07);
  }

  playMismatch(): void {
    this.playTone(240, 150, 0.14, 'sawtooth', 0.07, 0);
    this.playTone(170, 120, 0.16, 'triangle', 0.09, 0.08);
  }

  playRoundEnd(clearedAll: boolean): void {
    if (clearedAll) {
      this.playTone(523, 523, 0.11, 'triangle', 0.14, 0);
      this.playTone(659, 659, 0.11, 'triangle', 0.14, 0.1);
      this.playTone(784, 784, 0.11, 'triangle', 0.15, 0.2);
      this.playTone(1046, 1318, 0.28, 'triangle', 0.18, 0.3);
    } else {
      this.playTone(440, 392, 0.16, 'triangle', 0.12, 0);
      this.playTone(349, 294, 0.24, 'triangle', 0.12, 0.15);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
