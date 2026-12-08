import type { PlacementRecord } from '@valleyyield/shared';

interface EditModeBarProps {
  selectedPlacement: PlacementRecord | null;
  pendingPlotCost?: number;
  hasChanges: boolean;
  busy: boolean;
  onRotate: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export function EditModeBar({
  selectedPlacement,
  pendingPlotCost,
  hasChanges,
  busy,
  onRotate,
  onSave,
  onCancel,
}: EditModeBarProps) {
  const isPendingPlot = selectedPlacement?.id === '__pending_plot__';
  const isPendingSprinkler = selectedPlacement?.id === '__pending_sprinkler__';
  return (
    <div
      data-testid="edit-mode-bar"
      className="pointer-events-auto absolute bottom-16 sm:bottom-auto sm:top-3 left-1/2 -translate-x-1/2 z-30 wood-panel px-2.5 py-1.5 flex flex-col items-center gap-1.5 max-w-[calc(100%-20px)]"
    >
      <div className="pixel-font text-[9.5px] sm:text-[10px] text-[#3d210f] font-bold text-center">
        📐 EDIT MODE •{' '}
        {isPendingPlot
          ? `NEW PLOT (${pendingPlotCost ?? 50} B) — Click a green tile to place & buy`
          : isPendingSprinkler
            ? 'NEW SPRINKLER (1×1) — Click a green tile to place & buy (blue = watered area)'
            : selectedPlacement
              ? `Selected: ${selectedPlacement.id.replace('_', ' ')} (${selectedPlacement.gridX}, ${selectedPlacement.gridZ}) ${selectedPlacement.rotation}°`
              : 'Click a plot/sprinkler to move, or hover an empty spot to buy'}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="edit-rotate-btn"
          disabled={busy || !selectedPlacement}
          onClick={onRotate}
          className="zone-chip pixel-font px-2 py-1 font-bold disabled:opacity-40"
        >
          ↻ Rotate
        </button>
        <button
          type="button"
          data-testid="edit-save-btn"
          disabled={busy || !hasChanges}
          onClick={onSave}
          className="zone-chip active pixel-font px-2.5 py-1 font-bold disabled:opacity-40"
        >
          ✓ Save Layout
        </button>
        <button
          type="button"
          data-testid="edit-cancel-btn"
          disabled={busy}
          onClick={onCancel}
          className="zone-chip pixel-font px-2 py-1 font-bold"
        >
          ✕ Close
        </button>
      </div>
    </div>
  );
}
