import type { TimeOfDay } from '@valleyyield/shared';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from './audioSettings.js';

const COZY_DAY_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63];
const COZY_NIGHT_NOTES = [220.0, 261.63, 293.66, 329.63, 392.0, 329.63, 293.66, 261.63];

/**
 * Procedural WebAudio engine for ValleyYield farm SFX and cozy ambient music.
 * Lazily opens AudioContext only after a user gesture to prevent autoplay warnings.
 */
export class FarmAudioEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private disposed = false;
  private paused = false;
  private settings: AudioSettings;
  private timeOfDay: TimeOfDay = 'day';
  private musicTimerId: number | null = null;
  private noteStep = 0;

  constructor(initialSettings: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
    this.settings = { ...initialSettings };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleVisibilityChange = (): void => {
    this.syncMusicLoop();
  };

  unlock(): void {
    if (this.disposed || typeof window === 'undefined') return;
    this.unlocked = true;
    const ctx = this.ensureCtx();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.syncMusicLoop();
  }

  setSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.syncMusicLoop();
  }

  setTimeOfDay(mode: TimeOfDay): void {
    this.timeOfDay = mode;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncMusicLoop();
  }

  private effectiveSfxGain(): number {
    if (this.settings.muted) return 0;
    return this.settings.masterVolume * this.settings.sfxVolume;
  }

  private effectiveMusicGain(): number {
    if (this.settings.muted || this.paused) return 0;
    if (typeof document !== 'undefined' && document.hidden) return 0;
    return this.settings.masterVolume * this.settings.musicVolume;
  }

  private ensureCtx(): AudioContext | null {
    if (this.disposed || !this.unlocked || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private syncMusicLoop(): void {
    if (this.disposed || typeof window === 'undefined') return;
    const shouldPlay = this.unlocked && this.effectiveMusicGain() > 0.005;

    if (!shouldPlay) {
      if (this.musicTimerId !== null) {
        window.clearInterval(this.musicTimerId);
        this.musicTimerId = null;
      }
      return;
    }

    if (this.musicTimerId === null) {
      this.musicTimerId = window.setInterval(() => {
        this.tickMusicNote();
      }, 650);
    }
  }

  private tickMusicNote(): void {
    const vol = this.effectiveMusicGain();
    if (vol <= 0.005) return;
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;

    const scale = this.timeOfDay === 'night' ? COZY_NIGHT_NOTES : COZY_DAY_NOTES;
    const freq = scale[this.noteStep % scale.length];
    this.noteStep += 1;

    // Gentle rest every 4th beat for cozy breathing room
    if (this.noteStep % 4 === 0) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = this.timeOfDay === 'night' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const amp = 0.045 * vol;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.55);

    // Occasional soft bird/cricket ambient harmonic
    if (this.noteStep % 7 === 0) {
      const amb = ctx.createOscillator();
      const ambGain = ctx.createGain();
      amb.type = 'sine';
      const base = this.timeOfDay === 'night' ? 1950 : 1240;
      amb.frequency.setValueAtTime(base, now + 0.1);
      amb.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.19);
      ambGain.gain.setValueAtTime(0.0001, now + 0.1);
      ambGain.gain.linearRampToValueAtTime(0.015 * vol, now + 0.13);
      ambGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      amb.connect(ambGain);
      ambGain.connect(ctx.destination);
      amb.start(now + 0.1);
      amb.stop(now + 0.25);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainScale: number,
    delaySec = 0,
  ): void {
    const vol = this.effectiveSfxGain();
    if (vol <= 0.005) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + durationSec);
    }

    gain.gain.setValueAtTime(Math.max(0.0001, gainScale * vol), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
  }

  playUiClick(): void {
    this.playTone(620, 760, 0.045, 'triangle', 0.06);
  }

  playPlant(): void {
    this.playTone(210, 320, 0.09, 'triangle', 0.11);
  }

  playWater(): void {
    this.playTone(420, 680, 0.08, 'sine', 0.09);
    this.playTone(540, 860, 0.09, 'sine', 0.07, 0.05);
  }

  playHarvest(): void {
    this.playTone(523.25, 659.25, 0.08, 'triangle', 0.1);
    this.playTone(659.25, 880, 0.11, 'triangle', 0.1, 0.05);
  }

  playGoldenHarvest(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.playTone(f, f * 1.03, 0.16, 'triangle', 0.12, i * 0.055));
  }

  playCoin(): void {
    this.playTone(987.77, 1318.51, 0.07, 'sine', 0.09);
    this.playTone(1318.51, 1567.98, 0.14, 'sine', 0.09, 0.06);
  }

  playChop(): void {
    this.playTone(170, 75, 0.08, 'square', 0.09);
    this.playTone(260, 120, 0.06, 'triangle', 0.07, 0.02);
  }

  playOrderComplete(): void {
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((f, i) => this.playTone(f, f, 0.18, 'triangle', 0.11, i * 0.05));
  }

  playLevelUp(): void {
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    fanfare.forEach((f, i) => this.playTone(f, f * 1.02, 0.22, 'triangle', 0.13, i * 0.075));
  }

  playError(): void {
    this.playTone(210, 130, 0.14, 'sawtooth', 0.07);
  }

  dispose(): void {
    this.disposed = true;
    if (this.musicTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
