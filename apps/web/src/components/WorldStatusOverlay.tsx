import { CROP_CONFIGS, type PlotSnapshot } from '@valleyyield/shared';
import { useEffect, useState } from 'react';
import type { PlotScreenMarker } from '../scene/ValleySceneManager.js';

interface WorldStatusOverlayProps {
  plots: PlotSnapshot[];
  enabled: boolean;
  getMarkers: (plots: PlotSnapshot[], nowMs: number) => PlotScreenMarker[];
  getServerNowMs: () => number;
  onClickPlot: (plotId: string) => void;
}

function formatShortCountdown(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return `${h}h${m > 0 ? `${m}m` : ''}`;
  }
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m${s > 0 && m < 10 ? `${s}s` : ''}`;
  }
  return `${Math.max(1, seconds)}s`;
}

export function WorldStatusOverlay({
  plots,
  enabled,
  getMarkers,
  getServerNowMs,
  onClickPlot,
}: WorldStatusOverlayProps) {
  const [markers, setMarkers] = useState<PlotScreenMarker[]>([]);

  useEffect(() => {
    if (!enabled) {
      setMarkers([]);
      return;
    }
    const update = () => {
      setMarkers(getMarkers(plots, getServerNowMs()));
    };
    update();
    const id = window.setInterval(update, 170);
    return () => window.clearInterval(id);
  }, [enabled, getMarkers, getServerNowMs, plots]);

  if (!enabled || markers.length === 0) return null;

  return (
    <div
      data-testid="world-status-overlay"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {markers.map((m) => {
        const cropName = m.cropId ? CROP_CONFIGS[m.cropId].name : 'Crop';
        if (m.stage === 'mature') {
          return (
            <button
              key={m.plotId}
              type="button"
              data-testid={`plot-bubble-${m.plotId}`}
              title={`${cropName} ready to harvest!`}
              onClick={() => onClickPlot(m.plotId)}
              style={{ left: `${m.x}px`, top: `${m.y}px` }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full pixel-font text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#2f7d22] text-[#f5ffe8] border-2 border-[#d4ff9e] shadow-lg animate-bounce cursor-pointer whitespace-nowrap"
            >
              🌾 Ready
            </button>
          );
        }
        if (m.stage === 'planted_dry') {
          return (
            <button
              key={m.plotId}
              type="button"
              data-testid={`plot-bubble-${m.plotId}`}
              title={`${cropName} needs water (withers in ${formatShortCountdown(m.remainingSeconds)})`}
              onClick={() => onClickPlot(m.plotId)}
              style={{ left: `${m.x}px`, top: `${m.y}px` }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full pixel-font text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#1e5aa8]/95 text-[#e8f6ff] border-2 border-[#8cd2ff] shadow cursor-pointer whitespace-nowrap"
            >
              💧 Water
            </button>
          );
        }
        if (m.stage === 'withered') {
          return (
            <button
              key={m.plotId}
              type="button"
              data-testid={`plot-bubble-${m.plotId}`}
              title={`${cropName} withered — clear into Compost`}
              onClick={() => onClickPlot(m.plotId)}
              style={{ left: `${m.x}px`, top: `${m.y}px` }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full pixel-font text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#7a281b]/95 text-[#ffece6] border-2 border-[#ff9d80] shadow cursor-pointer whitespace-nowrap"
            >
              ♻ Compost
            </button>
          );
        }
        return (
          <button
            key={m.plotId}
            type="button"
            data-testid={`plot-bubble-${m.plotId}`}
            title={`${cropName}: ${formatShortCountdown(m.remainingSeconds)} left`}
            onClick={() => onClickPlot(m.plotId)}
            style={{ left: `${m.x}px`, top: `${m.y}px` }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full pixel-font text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-[#24160d]/85 text-[#ffe8b5] border border-[#b57a42] shadow cursor-pointer whitespace-nowrap"
          >
            ⏱ {formatShortCountdown(m.remainingSeconds)}
          </button>
        );
      })}
    </div>
  );
}
