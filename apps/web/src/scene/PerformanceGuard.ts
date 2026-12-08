import * as THREE from 'three';

export type QualityTier = 'high' | 'medium' | 'low';

export interface PerfStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  tier: QualityTier;
  gpuBackend: string;
}

export interface RendererStatsSnapshot {
  drawCalls: number;
  triangles: number;
  geometries: number;
}

const TIER_ORDER: QualityTier[] = ['low', 'medium', 'high'];

export function detectGpuBackend(renderer: THREE.WebGLRenderer): string {
  const api = renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const raw = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '').trim();
      if (raw) {
        // Strip verbose ANGLE wrapper while keeping the GPU model recognizable
        const angleMatch = raw.match(/ANGLE \([^,]+,\s*(.+?)(?:,|\s*\(0x|\)$)/i);
        const clean = (angleMatch ? angleMatch[1] : raw)
          .replace(/Direct3D\d+.*$/i, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 28);
        if (clean) return `${api} • ${clean}`;
      }
    }
  } catch {
    // Ignore restricted WebGL debug extension errors
  }
  return `${api} • GPU`;
}

function readRendererStats(renderer?: THREE.WebGLRenderer | RendererStatsSnapshot): RendererStatsSnapshot {
  if (!renderer) {
    return { drawCalls: 0, triangles: 0, geometries: 0 };
  }
  if ('drawCalls' in renderer) {
    return renderer;
  }
  return {
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
  };
}

/**
 * Monitors real-time WebGL frame timings and adaptively scales quality tier
 * to sustain 60 FPS on mobile and desktop browsers as scene complexity grows.
 */
export class PerformanceGuard {
  private readonly maxTier: QualityTier;
  private readonly gpuBackend: string;
  private readonly sampleWindowMs: number;
  private readonly adaptIntervalMs: number;
  private readonly onTierChange?: (tier: QualityTier) => void;

  private tier: QualityTier;
  private lastSampleAtMs = 0;
  private lastAdaptAtMs = 0;
  private frameCount = 0;
  private lowStreak = 0;
  private highStreak = 0;

  constructor(options: {
    initialTier: QualityTier;
    gpuBackend?: string;
    sampleWindowMs?: number;
    adaptIntervalMs?: number;
    onTierChange?: (tier: QualityTier) => void;
  }) {
    this.maxTier = options.initialTier;
    this.tier = options.initialTier;
    this.gpuBackend = options.gpuBackend ?? 'WebGL2 • GPU';
    this.sampleWindowMs = options.sampleWindowMs ?? 500;
    this.adaptIntervalMs = options.adaptIntervalMs ?? 1500;
    this.onTierChange = options.onTierChange;
  }

  getTier(): QualityTier {
    return this.tier;
  }

  getGpuBackend(): string {
    return this.gpuBackend;
  }

  getRecommendedPixelRatio(devicePixelRatio: number): number {
    const dpr = Math.max(1, devicePixelRatio || 1);
    if (this.tier === 'high') return Math.min(dpr, 2);
    if (this.tier === 'medium') return Math.min(dpr, 1.25);
    return 1;
  }

  resetTiming(nowMs = performance.now()): void {
    this.lastSampleAtMs = nowMs;
    this.lastAdaptAtMs = nowMs;
    this.frameCount = 0;
  }

  recordFrame(
    nowMs: number,
    renderer?: THREE.WebGLRenderer | RendererStatsSnapshot,
  ): PerfStats | null {
    if (this.lastSampleAtMs === 0) {
      this.lastSampleAtMs = nowMs;
      this.lastAdaptAtMs = nowMs;
      return null;
    }

    this.frameCount += 1;
    const elapsedMs = nowMs - this.lastSampleAtMs;
    if (elapsedMs < this.sampleWindowMs) {
      return null;
    }

    const fps = Math.max(1, Math.round((this.frameCount * 1000) / elapsedMs));
    const frameMs = Math.round((elapsedMs / this.frameCount) * 10) / 10;
    this.lastSampleAtMs = nowMs;
    this.frameCount = 0;

    if (nowMs - this.lastAdaptAtMs >= this.adaptIntervalMs) {
      this.lastAdaptAtMs = nowMs;
      this.evaluateTierAdaptation(fps);
    }

    const rStats = readRendererStats(renderer);
    return {
      fps,
      frameMs,
      drawCalls: rStats.drawCalls,
      triangles: rStats.triangles,
      geometries: rStats.geometries,
      tier: this.tier,
      gpuBackend: this.gpuBackend,
    };
  }

  private evaluateTierAdaptation(fps: number): void {
    const idx = TIER_ORDER.indexOf(this.tier);
    const maxIdx = TIER_ORDER.indexOf(this.maxTier);

    if (fps < 40) {
      this.highStreak = 0;
      this.lowStreak += 1;
      if (this.lowStreak >= 2 && idx > 0) {
        this.lowStreak = 0;
        this.tier = TIER_ORDER[idx - 1];
        this.onTierChange?.(this.tier);
      }
    } else if (fps >= 55) {
      this.lowStreak = 0;
      this.highStreak += 1;
      if (this.highStreak >= 4 && idx < maxIdx) {
        this.highStreak = 0;
        this.tier = TIER_ORDER[idx + 1];
        this.onTierChange?.(this.tier);
      }
    } else {
      this.lowStreak = 0;
      this.highStreak = 0;
    }
  }
}
