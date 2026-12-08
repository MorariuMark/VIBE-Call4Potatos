import { RAIN_BARREL_TIERS, type ProfileSnapshot } from '@valleyyield/shared';

interface RainBarrelModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onCollect: () => void;
  onUpgrade: () => void;
}

function formatDuration(sec: number): string {
  if (sec <= 0) return 'Ready';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

export function RainBarrelModal({
  profile,
  busy,
  onClose,
  onCollect,
  onUpgrade,
}: RainBarrelModalProps) {
  const barrel = profile.rainBarrel;
  const pct = Math.min(100, Math.round((barrel.storedWater / Math.max(1, barrel.capacity)) * 100));
  const canCollect = barrel.storedWater >= 0.5;
  const nextTier = RAIN_BARREL_TIERS.find((t) => t.tier === barrel.tier + 1) ?? null;
  const canUpgrade =
    nextTier !== null &&
    profile.farmBucks >= nextTier.costBucks &&
    profile.wood >= nextTier.costWood;

  return (
    <div
      data-testid="rain-barrel-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[420px] flex flex-col p-3.5 gap-3 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#4a2610]">
              🛢️ RAIN BARREL (TIER {barrel.tier}/{barrel.maxTier})
            </div>
            <div className="text-[11px] text-[#6b3a1b]">
              Passive free water collector beside your Farmhouse
            </div>
          </div>
          <button
            type="button"
            data-testid="close-rain-barrel-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 text-[10px]"
          >
            ✕ Close
          </button>
        </div>

        <div className="wood-inner p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-[#1f5596]">💧 Stored: {barrel.storedWater.toFixed(2)} / {barrel.capacity} W</span>
            <span className="pixel-font text-[9.5px] text-[#6b3a1b]">
              1.0 W / {Math.round(barrel.regenSecondsPerWater / 60)}m
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-[#d8b888] border border-[#8c5a2b] overflow-hidden">
            <div
              className="h-full bg-[#3594f2] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#593310]">
            <span>
              {barrel.storedWater >= barrel.capacity
                ? 'Barrel full — collect to keep filling!'
                : `Next full 1 W in ${formatDuration(barrel.secondsToNextWater)}`}
            </span>
            <span>Need ≥ 0.50 W</span>
          </div>

          <button
            type="button"
            data-testid="collect-rain-barrel-btn"
            disabled={busy || !canCollect}
            onClick={onCollect}
            className="pixel-font mt-1 w-full rounded border-2 border-[#1b4a7a] bg-[#2870bd] hover:bg-[#3182d9] disabled:opacity-50 py-2 text-xs font-bold text-[#eef6ff] shadow cursor-pointer disabled:cursor-not-allowed"
          >
            {canCollect
              ? `💧 Collect +${barrel.storedWater.toFixed(2)} Free Water`
              : `Collecting... (${barrel.storedWater.toFixed(2)} / 0.50 W)`}
          </button>
        </div>

        <div className="wood-inner p-2.5 text-[11px] text-[#4a2610] bg-[#fff4da] leading-snug">
          <span className="font-bold text-[#2864b8]">Free Water Note:</span> Rain Barrel water
          grows any crop for Farm Bucks &amp; XP! Play Well Mini-Games or Offerwalls to mint Harvest Gold.
        </div>

        {nextTier ? (
          <div className="wood-inner p-2.5 flex items-center justify-between gap-2">
            <div className="text-xs">
              <div className="font-bold text-[#4a2610]">
                Upgrade to Tier {nextTier.tier} ({nextTier.capacity} W cap, 1W /{' '}
                {Math.round(nextTier.regenSecondsPerWater / 60)}m)
              </div>
              <div className="text-[11px] text-[#6b3a1b]">
                Cost: {nextTier.costBucks} B • {nextTier.costWood} 🪵
              </div>
            </div>
            <button
              type="button"
              data-testid="upgrade-rain-barrel-btn"
              disabled={busy || !canUpgrade}
              onClick={onUpgrade}
              className="zone-chip active pixel-font px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-45 shrink-0"
            >
              ⬆ Upgrade
            </button>
          </div>
        ) : (
          <div className="wood-inner p-2 text-center text-xs font-bold text-[#2f7d22]">
            ✓ Max Tier Reached (12 W • 15m/W)
          </div>
        )}
      </div>
    </div>
  );
}
