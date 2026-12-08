import { useState } from 'react';
import type { PerfStats } from '../scene/PerformanceGuard.js';

interface FpsCounterProps {
  stats: PerfStats | null;
}

export function FpsCounter({ stats }: FpsCounterProps) {
  const [expanded, setExpanded] = useState(false);

  const fps = stats?.fps ?? 0;
  const dotColor =
    !stats
      ? 'bg-[#9ca3af]'
      : fps >= 50
        ? 'bg-[#22c55e]'
        : fps >= 30
          ? 'bg-[#f59e0b]'
          : 'bg-[#ef4444]';

  return (
    <button
      type="button"
      data-testid="fps-counter"
      onClick={() => setExpanded((prev) => !prev)}
      title="Click to toggle GPU & draw-call details"
      className="pointer-events-auto absolute top-2 left-2 sm:top-2.5 sm:left-3 z-30 flex items-center gap-1.5 rounded border-2 border-[#3d210f] bg-[#24160d]/90 px-2 py-0.5 text-[#faebd0] shadow-md hover:brightness-110 cursor-pointer"
    >
      <span className={`inline-block w-2 h-2 rounded-full ${dotColor}`} />
      <span className="pixel-font text-[9px] font-bold tracking-wide">
        {stats ? `${stats.fps} FPS` : '-- FPS'}
      </span>
      {expanded && stats && (
        <span
          data-testid="fps-counter-details"
          className="pixel-font text-[8px] text-[#e8c68e] border-l border-[#6b4426] pl-1.5"
        >
          {stats.drawCalls} DC • {stats.tier.toUpperCase()} • {stats.gpuBackend}
        </span>
      )}
    </button>
  );
}
