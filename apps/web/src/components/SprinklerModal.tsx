import {
  doesSprinklerCoverPlot,
  type ProfileSnapshot,
  type SprinklerSnapshot,
} from '@valleyyield/shared';
import { useState } from 'react';

interface SprinklerModalProps {
  profile: ProfileSnapshot;
  sprinkler: SprinklerSnapshot;
  busy: boolean;
  onClose: () => void;
  onFill: (sprinklerId: string, amount: number) => void;
}

export function SprinklerModal({
  profile,
  sprinkler,
  busy,
  onClose,
  onFill,
}: SprinklerModalProps) {
  const [amountStr, setAmountStr] = useState(() =>
    profile.water >= 2 ? '2' : profile.water > 0 ? String(Math.floor(profile.water * 10) / 10) : '0',
  );

  const placementById = new Map(profile.placements.map((p) => [p.id, p]));
  const coveredPlots = profile.plots.filter((pl) => {
    const pRec = placementById.get(pl.plotId);
    return pRec ? doesSprinklerCoverPlot({ gridX: sprinkler.gridX, gridZ: sprinkler.gridZ }, pRec) : false;
  });

  const parsedAmount = Number(amountStr);
  const canFill =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= profile.water + 1e-9;

  return (
    <div
      data-testid="sprinkler-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[400px] flex flex-col p-3 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold">
              💦 {sprinkler.sprinklerId.replace('_', ' ').toUpperCase()} ({sprinkler.gridX},{' '}
              {sprinkler.gridZ})
            </div>
            <div className="text-[11px] text-[#5e3414]">
              Covers 8 surrounding squares • {coveredPlots.length} plot(s) in range
            </div>
          </div>
          <button
            type="button"
            data-testid="close-sprinkler-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="wood-inner p-3 flex flex-col gap-2.5">
          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-[#5e3414]">Stored in Sprinkler</div>
              <div className="pixel-font text-sm font-bold text-[#1d63b8]">
                💧 {sprinkler.waterStored.toFixed(1)} W
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-[#5e3414]">Your Water</div>
              <div className="pixel-font text-xs font-bold text-[#2864b8]">
                {profile.water.toFixed(1)} W
              </div>
            </div>
          </div>

          {sprinkler.insufficientWater && (
            <div
              data-testid="sprinkler-insufficient-warning"
              className="bg-[#fee2e2] border-2 border-[#dc2626] rounded p-2 text-[11px] text-[#991b1b] font-bold"
            >
              ⚠️ Not enough water for all dry plots in range. Some plots remain unwatered!
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="pixel-font text-[10px] font-bold">SELECT WATER TO FILL</div>
            <div className="flex items-center gap-1.5">
              {[1, 2, 5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={busy || profile.water < preset}
                  onClick={() => setAmountStr(String(preset))}
                  className="zone-chip pixel-font px-2 py-1 text-[10px] font-bold disabled:opacity-40"
                >
                  {preset} W
                </button>
              ))}
              <button
                type="button"
                disabled={busy || profile.water <= 0}
                onClick={() => setAmountStr(String(Math.floor(profile.water * 100) / 100))}
                className="zone-chip pixel-font px-2 py-1 text-[10px] font-bold disabled:opacity-40"
              >
                Max
              </button>
            </div>

            <div className="flex items-center gap-2 mt-1">
              <input
                type="number"
                min="0.1"
                step="0.5"
                max={profile.water}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                data-testid="sprinkler-fill-input"
                className="flex-1 bg-[#faebd0] border-2 border-[#a86c32] rounded px-2 py-1.5 text-xs font-bold text-[#3d210f]"
              />
              <button
                type="button"
                data-testid="sprinkler-fill-btn"
                disabled={busy || !canFill}
                onClick={() => onFill(sprinkler.sprinklerId, parsedAmount)}
                className="zone-chip active pixel-font px-3 py-1.5 font-bold disabled:opacity-40"
              >
                💧 Fill
              </button>
            </div>
          </div>

          <div className="text-[10.5px] text-[#5e3414]">
            Automatically waters touching dry plots whenever they are planted or when water is added.
          </div>
        </div>
      </div>
    </div>
  );
}
