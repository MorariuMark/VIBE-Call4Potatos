/**
 * Lightweight procedural Web Audio synthesizer for Crow Shooter sound effects.
 */
export class CrowShooterSound {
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

  playShot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      // Low punchy thump
      this.playTone(190, 48, 0.14, 'sawtooth', 0.22);
      // Crisp white-noise crack
      const len = Math.floor(ctx.sampleRate * 0.11);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1450;
      const gain = ctx.createGain();
      gain.gain.value = 0.24;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore audio failures
    }
  }

  playEmptyClick(): void {
    this.playTone(900, 320, 0.04, 'square', 0.08);
  }

  playReloadStart(): void {
    this.playTone(320, 480, 0.08, 'square', 0.09);
    this.playTone(420, 280, 0.08, 'triangle', 0.08, 0.12);
  }

  playReloadDone(): void {
    this.playTone(520, 760, 0.09, 'triangle', 0.12);
    this.playTone(780, 960, 0.09, 'triangle', 0.11, 0.08);
  }

  playCrowHit(rescuedPumpkin: boolean): void {
    this.playTone(380, 140, 0.12, 'sawtooth', 0.14);
    this.playTone(640, 880, 0.11, 'sine', 0.12, 0.03);
    if (rescuedPumpkin) {
      this.playTone(587, 784, 0.12, 'triangle', 0.14, 0.1);
      this.playTone(784, 1046, 0.16, 'triangle', 0.14, 0.2);
    }
  }

  playPumpkinStolen(): void {
    this.playTone(360, 170, 0.24, 'sawtooth', 0.12);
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
