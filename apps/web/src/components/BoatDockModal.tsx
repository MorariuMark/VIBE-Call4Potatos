import { ITEM_DEFS, type ProfileSnapshot } from '@valleyyield/shared';

interface BoatDockModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onLoadCrate: (crateIndex: number) => void;
}

const ITEM_EMOJIS: Record<string, string> = {
  'crop:wheat': '🌾',
  'crop:potato': '🥔',
  'crop:tomato': '🍅',
  'crop:carrot': '🥕',
  'crop:strawberry': '🍓',
  'crop:corn': '🌽',
  'crop:pumpkin': '🎃',
  'crop:sugarcane': '🎋',
  'crop:golden_berry': '✨',
  'crop:cotton': '☁️',
  'crop:sunflower': '🌻',
  wood: '🪵',
};

function getOwnedQty(profile: ProfileSnapshot, itemKey: string): number {
  if (itemKey === 'wood') return Math.max(0, Math.floor(profile.wood));
  return Math.max(0, Math.floor(profile.inventory[itemKey] ?? 0));
}

function formatTimeRemaining(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function BoatDockModal({ profile, busy, onClose, onLoadCrate }: BoatDockModalProps) {
  const boat = profile.boatContract;
  const nowMs = Date.now();
  const filledCount = boat.crates.filter((c) => c.filled).length;

  return (
    <div
      data-testid="boat-dock-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[660px] max-h-[90%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>⛵</span>
              <span>
                RIVER DOCK CONTRACT — WEEK {boat.weekNumber}
              </span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5">
              {boat.title} • Fill all cargo crates so the river barge can sail and pay the completion
              bonus!
            </div>
          </div>
          <button
            type="button"
            data-testid="close-boat-dock-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Status & Completion Bonus Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="pixel-font text-[10px] font-bold">
                {boat.status === 'docked' ? '⚓ BARGE DOCKED' : '🌊 AT SEA'}
              </span>
              <span className="pixel-font text-[9.5px] font-bold text-[#1d4ed8]">
                {boat.status === 'docked'
                  ? `Closes in ${formatTimeRemaining(boat.expiresAtMs, nowMs)}`
                  : boat.nextArrivalAtMs
                    ? `Returns in ${formatTimeRemaining(boat.nextArrivalAtMs, nowMs)}`
                    : 'Returning soon'}
              </span>
            </div>
            <div className="text-[#5e3414]">
              Crates Loaded: <strong>{filledCount}</strong> / <strong>{boat.crates.length}</strong>
            </div>
          </div>

          <div className="bg-[#fff8dc] border border-[#d99b1e] rounded p-2.5 flex flex-col gap-1">
            <div className="pixel-font text-[10px] font-bold text-[#78350f]">
              🎁 FULL-SHIP DEPARTURE BONUS
            </div>
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <span className="text-[#2f6e18]">💵 +{boat.completionBonusBucks} B</span>
              <span className="text-[#1d4ed8]">✨ +{boat.completionBonusXp} XP</span>
              <span className="text-[#9e6804]">🪙 +{boat.completionBonusGold.toFixed(2)} HG</span>
              <span className="text-[9.5px] font-normal text-[#784812]">
                (💧 {boat.embeddedWater.toFixed(2)} W)
              </span>
            </div>
          </div>
        </div>

        {/* Crate List or Away Banner */}
        <div className="wood-inner p-2.5 overflow-y-auto flex-1 flex flex-col gap-2 text-xs">
          {boat.status === 'away' ? (
            <div
              data-testid="boat-away-banner"
              className="bg-[#faebd0] border border-[#b57a42] rounded p-5 flex flex-col items-center justify-center text-center gap-2 my-auto"
            >
              <div className="text-3xl">⛵</div>
              <div className="pixel-font text-xs font-bold">CARGO BOAT SAILED DOWNRIVER!</div>
              <div className="text-[11px] text-[#5e3414] max-w-[360px]">
                All crates for Week {boat.weekNumber} were shipped. The next merchant barge will dock
                automatically when its river voyage completes.
              </div>
            </div>
          ) : (
            boat.crates.map((crate) => {
              const owned = getOwnedQty(profile, crate.itemKey);
              const remaining = Math.max(0, crate.requiredQty - crate.deliveredQty);
              const canLoad = !busy && !crate.filled && owned > 0 && remaining > 0;
              const emoji = ITEM_DEFS[crate.itemKey]?.emoji ?? ITEM_EMOJIS[crate.itemKey] ?? '📦';
              const pct =
                crate.requiredQty > 0
                  ? Math.round((crate.deliveredQty / crate.requiredQty) * 100)
                  : 0;

              return (
                <div
                  key={crate.crateIndex}
                  data-testid={`boat-crate-row-${crate.crateIndex}`}
                  className={`rounded border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    crate.filled
                      ? 'bg-[#e3f5d5] border-[#4b8a2e]'
                      : 'bg-[#faebd0] border-[#b57a42]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded border-2 bg-[#f5e3c3] border-[#9e6e3e] flex items-center justify-center text-lg shrink-0">
                      {emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="pixel-font text-[11px] font-bold">
                          Crate #{crate.crateIndex + 1}: {crate.label}
                        </span>
                        <span className="pixel-font text-[10px] font-bold text-[#4a2610]">
                          {crate.deliveredQty}/{crate.requiredQty}
                        </span>
                        {crate.filled ? (
                          <span className="pixel-font text-[9px] px-1.5 py-0.5 rounded bg-[#2f7d22] text-white font-bold">
                            ✓ LOADED
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-[#5e3414]">In Shed: {owned}</span>
                        )}
                      </div>

                      <div className="w-full h-2 rounded-full bg-[#dcc29c] border border-[#9e6e3e] overflow-hidden mt-1">
                        <div
                          className={`h-full transition-all duration-200 ${
                            crate.filled ? 'bg-[#3b9c2b]' : 'bg-[#e09f3e]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="text-[10.5px] text-[#5e3414] mt-1 flex items-center gap-2.5 font-semibold">
                        <span className="text-[#2f6e18]">💵 +{crate.crateRewardBucks} B</span>
                        <span className="text-[#1d4ed8]">✨ +{crate.crateRewardXp} XP</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`load-boat-crate-btn-${crate.crateIndex}`}
                    disabled={!canLoad}
                    onClick={() => onLoadCrate(crate.crateIndex)}
                    className={`zone-chip pixel-font px-3 py-1.5 font-bold shrink-0 disabled:opacity-40 ${
                      canLoad && owned >= remaining ? 'active' : ''
                    }`}
                  >
                    {crate.filled
                      ? '✓ Filled'
                      : canLoad
                        ? `📦 Load (${Math.min(owned, remaining)})`
                        : 'Need Items'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
