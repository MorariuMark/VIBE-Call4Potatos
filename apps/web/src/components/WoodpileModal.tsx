import {
  BARN_REPAIR_CONFIG,
  FOREST_WOOD_CONFIG,
  SHED_UPGRADE_TIERS,
  type ProfileSnapshot,
} from '@valleyyield/shared';

interface WoodpileModalProps {
  profile: ProfileSnapshot;
  onClose: () => void;
  onOpenShed: () => void;
  onOpenBarn: () => void;
}

export function WoodpileModal({
  profile,
  onClose,
  onOpenShed,
  onOpenBarn,
}: WoodpileModalProps) {
  const nextShed = SHED_UPGRADE_TIERS.find((t) => t.tier === profile.shedTier + 1);
  const fillPct = Math.min(
    100,
    Math.round((profile.wood / Math.max(1, profile.woodpileCapacity)) * 100),
  );

  return (
    <div
      data-testid="woodpile-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[490px] max-h-[88%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>🪵</span>
              <span>WOODPILE STORAGE</span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5">
              Dedicated timber yard — separate from Shed crops &amp; seeds
            </div>
          </div>

          <button
            type="button"
            data-testid="close-woodpile-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="wood-inner p-3 flex flex-col gap-2.5 text-xs">
          {/* Capacity Meter */}
          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid="woodpile-count"
                className="pixel-font text-[11px] sm:text-xs font-bold text-[#4a2610]"
              >
                {profile.wood} / {profile.woodpileCapacity} Wood Logs
              </span>
              <span className="pixel-font text-[10px] text-[#6b3a1b]">{fillPct}% Full</span>
            </div>

            <div className="w-full h-3.5 bg-[#e3cba4] border border-[#8a562c] rounded overflow-hidden">
              <div
                className="h-full bg-[#8c4b1e] transition-all duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>

            <div className="text-[11px] text-[#5e3414]">
              Timber is stacked cleanly here in your Woodpile so chopping trees never fills your
              Shed ({profile.shedUsed}/{profile.shedCapacity} crop slots) or seed pouch.
            </div>
          </div>

          {/* How to Gather */}
          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col gap-1">
            <div className="pixel-font text-[10.5px] font-bold">🪓 HOW TO GATHER WOOD</div>
            <div className="text-[11px] text-[#5e3414] leading-relaxed">
              Click standing pine trees in the Western Forest to chop{' '}
              <strong>
                {FOREST_WOOD_CONFIG.minWood}–{FOREST_WOOD_CONFIG.maxWood} Wood
              </strong>{' '}
              (+{FOREST_WOOD_CONFIG.xpPerChop} XP per tree). Trees regrow after{' '}
              {Math.round(FOREST_WOOD_CONFIG.respawnSeconds / 60)} minutes.
            </div>
          </div>

          {/* Wood Uses */}
          <div className="pixel-font text-[10px] font-bold mt-0.5">WOOD USES &amp; PROGRESS</div>

          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="pixel-font text-[10.5px] font-bold">
                📦 Next Shed Upgrade {nextShed ? `(Tier ${nextShed.tier})` : '(Maxed)'}
              </div>
              <div className="text-[11px] text-[#5e3414]">
                {nextShed
                  ? `Wood: ${Math.min(profile.wood, nextShed.costWood)}/${nextShed.costWood} • Bucks: ${nextShed.costBucks} B → ${nextShed.capacity} crop slots`
                  : 'All Shed tiers unlocked!'}
              </div>
            </div>
            <button
              type="button"
              data-testid="woodpile-open-shed-btn"
              onClick={onOpenShed}
              className="zone-chip pixel-font px-2.5 py-1.5 font-bold shrink-0"
            >
              Open Shed
            </button>
          </div>

          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="pixel-font text-[10.5px] font-bold">
                🏚 Red Barn Repair {profile.barnRepaired ? '✓' : `(Lv ${BARN_REPAIR_CONFIG.unlockLevel})`}
              </div>
              <div className="text-[11px] text-[#5e3414]">
                {profile.barnRepaired
                  ? `Barn restored! (+${BARN_REPAIR_CONFIG.shedBonusCapacity} Shed crop capacity unlocked)`
                  : `Wood: ${Math.min(profile.wood, BARN_REPAIR_CONFIG.costWood)}/${BARN_REPAIR_CONFIG.costWood} • Bucks: ${BARN_REPAIR_CONFIG.costBucks} B → +${BARN_REPAIR_CONFIG.shedBonusCapacity} Shed slots`}
              </div>
            </div>
            <button
              type="button"
              data-testid="woodpile-open-barn-btn"
              onClick={onOpenBarn}
              className="zone-chip pixel-font px-2.5 py-1.5 font-bold shrink-0"
            >
              Open Barn
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
