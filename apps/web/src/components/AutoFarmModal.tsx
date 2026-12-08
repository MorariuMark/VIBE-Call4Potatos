import {
  CROP_CONFIGS,
  type AutoPlantMode,
  type CropId,
  type ProfileSnapshot,
  type UpdateAutoFarmRequest,
} from '@valleyyield/shared';

interface AutoFarmModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: UpdateAutoFarmRequest) => void;
}

const CROP_LIST = Object.values(CROP_CONFIGS);

export function AutoFarmModal({
  profile,
  busy,
  onClose,
  onUpdateSettings,
}: AutoFarmModalProps) {
  const selectedCropId: CropId = profile.autoPlantCropId ?? 'wheat';

  const modeOptions: Array<{ id: AutoPlantMode; title: string; desc: string }> = [
    {
      id: 'none',
      title: 'None (Leave Empty)',
      desc: 'Harvest ready crops and leave plots empty.',
    },
    {
      id: 'same',
      title: 'Same Seed',
      desc: 'Replant the same crop seed that was harvested (dry, no auto-water).',
    },
    {
      id: 'selected',
      title: 'Selected Seed',
      desc: 'Plant your chosen seed below after harvesting (dry, no auto-water).',
    },
  ];

  return (
    <div
      data-testid="auto-farm-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[440px] max-h-[86%] flex flex-col p-3 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold">
              🤖 AUTO-HARVEST &amp; PLANT
            </div>
            <div className="text-[11px] text-[#5e3414]">
              Automatically harvest mature crops and optionally replant dry seeds.
            </div>
          </div>
          <button
            type="button"
            data-testid="close-auto-farm-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="wood-inner p-2.5 flex flex-col gap-2.5 overflow-y-auto">
          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="pixel-font text-xs font-bold">Auto-Harvest Ready Crops</div>
              <div className="text-[11px] text-[#5e3414]">
                Harvests mature plots automatically when shed has space.
              </div>
            </div>
            <button
              type="button"
              data-testid="toggle-auto-harvest-btn"
              disabled={busy}
              onClick={() => onUpdateSettings({ autoHarvest: !profile.autoHarvest })}
              className={`zone-chip pixel-font px-3 py-1.5 font-bold shrink-0 ${
                profile.autoHarvest ? 'active' : ''
              }`}
            >
              {profile.autoHarvest ? '✓ ON' : 'OFF'}
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="pixel-font text-[10px] font-bold">
              AUTO-PLANT AFTER HARVEST (NO AUTO-WATER)
            </div>
            <div className="flex flex-col gap-1.5">
              {modeOptions.map((opt) => {
                const isSelected = profile.autoPlantMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`auto-plant-mode-${opt.id}`}
                    disabled={busy}
                    onClick={() =>
                      onUpdateSettings({
                        autoPlantMode: opt.id,
                        autoPlantCropId:
                          opt.id === 'selected' ? selectedCropId : profile.autoPlantCropId,
                      })
                    }
                    className={`text-left rounded border-2 p-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#ffe9b8] border-[#c47a1c]'
                        : 'bg-[#faebd0] border-[#b57a42] hover:brightness-105'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="pixel-font text-[11px] font-bold">
                        {isSelected ? '● ' : '○ '}
                        {opt.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5e3414] mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {profile.autoPlantMode === 'selected' && (
            <div className="flex flex-col gap-1.5">
              <div className="pixel-font text-[10px] font-bold">SELECT SEED TO PLANT</div>
              <div
                data-testid="auto-plant-seed-grid"
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
              >
                {CROP_LIST.map((crop) => {
                  const seedCount = profile.inventory[`seed:${crop.id}`] ?? 0;
                  const unlocked = profile.level >= crop.unlockLevel;
                  const isChosen = selectedCropId === crop.id;
                  return (
                    <button
                      key={crop.id}
                      type="button"
                      data-testid={`auto-plant-crop-${crop.id}`}
                      disabled={busy || !unlocked}
                      onClick={() =>
                        onUpdateSettings({
                          autoPlantMode: 'selected',
                          autoPlantCropId: crop.id,
                        })
                      }
                      className={`rounded border-2 px-2 py-1.5 text-left transition-colors ${
                        isChosen
                          ? 'bg-[#ffe9b8] border-[#c47a1c]'
                          : 'bg-[#faebd0] border-[#b57a42] hover:brightness-105'
                      } disabled:opacity-45`}
                    >
                      <div className="pixel-font text-[10px] font-bold truncate">
                        {crop.name}
                      </div>
                      <div className="text-[10px] text-[#5e3414]">
                        {unlocked ? `Seeds: ${seedCount}` : `Unlock Lv ${crop.unlockLevel}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-[#f3dcba] border border-[#b57a42] rounded px-2.5 py-1.5 text-[10.5px] text-[#5e3414]">
            Auto-planted crops start as <strong>planted dry</strong> and will not spend Water
            automatically. If you run out of seeds, the plot stays empty.
          </div>
        </div>
      </div>
    </div>
  );
}
