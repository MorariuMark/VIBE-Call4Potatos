import type {
  DevPatchProfileRequest,
  ProfileSnapshot,
  ProfileSummary,
} from '@valleyyield/shared';
import { useState } from 'react';

interface DevProfileInspectorProps {
  profiles: ProfileSummary[];
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onSwitchProfile: (id: string) => void;
  onCreateProfile: (name: string) => void;
  onResetProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onPatchProfile: (patch: DevPatchProfileRequest) => void;
}

export function DevProfileInspector({
  profiles,
  profile,
  busy,
  onClose,
  onSwitchProfile,
  onCreateProfile,
  onResetProfile,
  onDeleteProfile,
  onPatchProfile,
}: DevProfileInspectorProps) {
  const [newName, setNewName] = useState('');
  const [water, setWater] = useState(String(profile.water));
  const [farmBucks, setFarmBucks] = useState(String(profile.farmBucks));
  const [harvestGold, setHarvestGold] = useState(String(profile.harvestGold));
  const [wood, setWood] = useState(String(profile.wood));
  const [level, setLevel] = useState(String(profile.level));
  const [wheatSeeds, setWheatSeeds] = useState(String(profile.inventory['seed:wheat'] ?? 0));

  const applyEdits = () => {
    onPatchProfile({
      water: Number(water),
      farmBucks: Number(farmBucks),
      harvestGold: Number(harvestGold),
      wood: Number(wood),
      level: Number(level),
      wheatSeeds: Number(wheatSeeds),
    });
  };

  return (
    <div
      data-testid="dev-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/60 flex items-center justify-center p-3"
    >
      <div className="ctrl-panel w-full max-w-[480px] max-h-[88%] flex flex-col p-3 gap-2.5">
        <div className="flex items-center justify-between">
          <span className="pixel-font text-xs text-[#ffd875]">
            🛠 DEV PROFILE INSPECTOR (SQLITE)
          </span>
          <button
            type="button"
            data-testid="close-dev-modal-btn"
            onClick={onClose}
            className="ctrl-btn pixel-font"
          >
            ✕ Close
          </button>
        </div>

        <div className="overflow-y-auto flex-1 flex flex-col gap-2.5 pr-1 text-xs">
          <div className="border border-[#593a24] rounded p-2 flex flex-col gap-1.5">
            <div className="pixel-font text-[9px] text-[#cfa97c]">PROFILES</div>
            <div className="flex flex-wrap gap-1">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSwitchProfile(p.id)}
                  className={`ctrl-btn pixel-font ${p.id === profile.id ? 'active' : ''}`}
                >
                  {p.name} (Lv {p.level})
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 mt-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New profile name..."
                className="flex-1 bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs text-[#f6e7cf]"
              />
              <button
                type="button"
                disabled={busy || !newName.trim()}
                onClick={() => {
                  onCreateProfile(newName.trim());
                  setNewName('');
                }}
                className="ctrl-btn pixel-font disabled:opacity-40"
              >
                + Create
              </button>
            </div>
            <div className="flex gap-1.5 mt-1">
              <button
                type="button"
                data-testid="dev-reset-profile-btn"
                disabled={busy}
                onClick={() => onResetProfile(profile.id)}
                className="ctrl-btn pixel-font"
              >
                ↺ Reset Active
              </button>
              <button
                type="button"
                disabled={busy || profiles.length <= 1}
                onClick={() => onDeleteProfile(profile.id)}
                className="ctrl-btn pixel-font disabled:opacity-40"
              >
                🗑 Delete Active
              </button>
            </div>
          </div>

          <div className="border border-[#593a24] rounded p-2 flex flex-col gap-2">
            <div className="pixel-font text-[9px] text-[#cfa97c]">EDIT STATE</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-[10px]">
                Water (W)
                <input
                  type="number"
                  step="0.5"
                  data-testid="dev-input-water"
                  value={water}
                  onChange={(e) => setWater(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px]">
                Farm Bucks
                <input
                  type="number"
                  data-testid="dev-input-bucks"
                  value={farmBucks}
                  onChange={(e) => setFarmBucks(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px]">
                Harvest Gold
                <input
                  type="number"
                  step="0.1"
                  data-testid="dev-input-gold"
                  value={harvestGold}
                  onChange={(e) => setHarvestGold(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px]">
                Wood
                <input
                  type="number"
                  data-testid="dev-input-wood"
                  value={wood}
                  onChange={(e) => setWood(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px]">
                Level (1–10)
                <input
                  type="number"
                  min="1"
                  max="10"
                  data-testid="dev-input-level"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px]">
                Wheat Seeds
                <input
                  type="number"
                  data-testid="dev-input-seeds"
                  value={wheatSeeds}
                  onChange={(e) => setWheatSeeds(e.target.value)}
                  className="bg-[#140f0c] border border-[#593a24] rounded px-2 py-1 text-xs"
                />
              </label>
            </div>
            <button
              type="button"
              data-testid="dev-apply-btn"
              disabled={busy}
              onClick={applyEdits}
              className="ctrl-btn active pixel-font py-1.5"
            >
              ✓ Apply Edits
            </button>
          </div>

          <div className="border border-[#593a24] rounded p-2 flex flex-col gap-1.5">
            <div className="pixel-font text-[9px] text-[#cfa97c]">
              FAST-FORWARD SERVER TIMERS
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="dev-ff-5m"
                disabled={busy}
                onClick={() => onPatchProfile({ fastForwardSeconds: 300 })}
                className="ctrl-btn pixel-font"
              >
                +5 min
              </button>
              <button
                type="button"
                data-testid="dev-ff-2h"
                disabled={busy}
                onClick={() => onPatchProfile({ fastForwardSeconds: 7200 })}
                className="ctrl-btn pixel-font"
              >
                +2 hr (Decay)
              </button>
              <button
                type="button"
                data-testid="dev-ff-16h"
                disabled={busy}
                onClick={() => onPatchProfile({ fastForwardSeconds: 57600 })}
                className="ctrl-btn pixel-font"
              >
                +16 hr
              </button>
            </div>
            <button
              type="button"
              data-testid="dev-grant-crops-btn"
              disabled={busy}
              onClick={() =>
                onPatchProfile({
                  crops: {
                    wheat: 25,
                    potato: 25,
                    tomato: 15,
                  },
                })
              }
              className="ctrl-btn pixel-font mt-1"
            >
              🌾 Grant Test Crops (25 Wheat, 25 Potato, 15 Tomato)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
