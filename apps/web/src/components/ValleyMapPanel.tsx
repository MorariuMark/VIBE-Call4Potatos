import type { CameraPresetId } from '@valleyyield/shared';

interface ValleyMapPanelProps {
  activePreset: CameraPresetId;
  onSelectPreset: (preset: CameraPresetId) => void;
}

const PRESET_LIST: { id: CameraPresetId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'homestead', label: 'Homestead' },
  { id: 'plots', label: '3 Plots' },
  { id: 'farmer', label: 'Farmer' },
  { id: 'barn', label: 'Broken Barn' },
  { id: 'forest', label: 'Pine Forest' },
  { id: 'windmill', label: 'Windmill' },
  { id: 'mine', label: 'Mine/Falls' },
  { id: 'orders', label: 'Order Board' },
  { id: 'dock', label: 'River Dock' },
  { id: 'market', label: 'Market Sq.' },
];

export function ValleyMapPanel({ activePreset, onSelectPreset }: ValleyMapPanelProps) {
  return (
    <div
      data-testid="hud-valleymap"
      className="pointer-events-auto hidden sm:block wood-panel absolute top-10 left-3 z-20 p-1.5 w-[188px]"
    >
      <div className="pixel-font text-[9px] text-[#4a2610] text-center font-bold mb-1">
        VALLEY MAP
      </div>
      <div className="wood-inner p-1 grid grid-cols-2 gap-1">
        {PRESET_LIST.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelectPreset(p.id)}
            className={`zone-chip pixel-font ${activePreset === p.id ? 'active' : ''}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="pixel-font text-[7.5px] text-[#5e3414] text-center mt-1">
        SERVER-SYNCED SQLITE
      </div>
    </div>
  );
}
