import {
  ANIMAL_PEN_DEFS,
  ITEM_DEFS,
  type AnimalPenKind,
  type AnimalPenStatus,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface AnimalBarnModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onBuildPen: (kind: AnimalPenKind) => void;
  onBuyAnimal: (kind: AnimalPenKind) => void;
  onFeedPen: (kind: AnimalPenKind) => void;
  onCollectPen: (kind: AnimalPenKind) => void;
  onRevivePen: (kind: AnimalPenKind) => void;
  onOpenBarnTab: () => void;
}

const PEN_ORDER: AnimalPenKind[] = ['chicken_coop', 'pig_pen', 'sheep_pasture', 'cow_stall'];

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

function evaluateClientPenStatus(
  rawStatus: AnimalPenStatus,
  readyAtMs: number | null,
  dormantAtMs: number | null,
  nowMs: number,
): { status: AnimalPenStatus; remainingSeconds: number } {
  if (rawStatus === 'dormant' || (dormantAtMs !== null && nowMs >= dormantAtMs)) {
    return { status: 'dormant', remainingSeconds: 0 };
  }
  if (rawStatus === 'producing' && readyAtMs !== null) {
    if (nowMs >= readyAtMs) {
      return { status: 'ready', remainingSeconds: 0 };
    }
    return { status: 'producing', remainingSeconds: Math.ceil((readyAtMs - nowMs) / 1000) };
  }
  return { status: rawStatus, remainingSeconds: 0 };
}

export function AnimalBarnModal({
  profile,
  busy,
  onClose,
  onBuildPen,
  onBuyAnimal,
  onFeedPen,
  onCollectPen,
  onRevivePen,
  onOpenBarnTab,
}: AnimalBarnModalProps) {
  const [clockDeltaMs, setClockDeltaMs] = useState(0);

  useEffect(() => {
    setClockDeltaMs(0);
    const id = window.setInterval(() => setClockDeltaMs((d) => d + 1000), 1000);
    return () => window.clearInterval(id);
  }, [profile.serverTimeMs]);

  const effectiveNowMs = profile.serverTimeMs + clockDeltaMs;
  const plankQty = Math.floor(profile.inventory['mat:plank'] ?? 0);
  const stoneQty = Math.floor(profile.inventory['mat:stone'] ?? 0);
  const tonicQty = Math.floor(profile.inventory['feed:recovery_tonic'] ?? 0);

  return (
    <div
      data-testid="animal-barn-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-3"
    >
      <div className="wood-panel w-full max-w-[740px] max-h-[92%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>🐄</span>
              <span>RED BARN &amp; ANIMAL PASTURES</span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5">
              Feed animals using Feed Mill mixes &amp; Water. Collect within 24h before dormancy!
            </div>
          </div>
          <button
            type="button"
            data-testid="close-animals-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        {!profile.barnRepaired && (
          <div className="bg-[#fff3cd] border-2 border-[#d49a1a] rounded p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <strong className="pixel-font text-[10.5px]">🏚 RED BARN NEEDS REPAIR (LV 3)</strong>
              <div className="text-[11px] text-[#5c3d00]">
                Repair the Barn first to unlock all 4 animal pastures &amp; +15 Shed capacity.
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenBarnTab}
              className="zone-chip active pixel-font px-2.5 py-1 text-[10px] font-bold"
            >
              🔨 Open Barn Repair
            </button>
          </div>
        )}

        <div className="wood-inner p-2.5 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {PEN_ORDER.map((kind) => {
            const def = ANIMAL_PEN_DEFS[kind];
            const pen = profile.animalPens.find((p) => p.kind === kind) ?? {
              kind,
              built: false,
              animalCount: 0,
              maxAnimals: def.maxAnimals,
              status: 'idle' as const,
              fedAtMs: null,
              readyAtMs: null,
              dormantAtMs: null,
              remainingSeconds: 0,
            };
            const liveState = evaluateClientPenStatus(
              pen.status,
              pen.readyAtMs,
              pen.dormantAtMs,
              effectiveNowMs,
            );
            const feedDef = ITEM_DEFS[def.feedItemKey];
            const prodDef = ITEM_DEFS[def.productItemKey];
            const feedOwned = Math.floor(profile.inventory[def.feedItemKey] ?? 0);
            const unlocked = profile.level >= def.unlockLevel && profile.barnRepaired;

            const canBuild =
              unlocked &&
              profile.farmBucks >= def.buildCostBucks &&
              profile.wood >= def.buildCostWood &&
              plankQty >= def.buildCostPlanks &&
              stoneQty >= def.buildCostStone;

            return (
              <div
                key={kind}
                data-testid={`pen-card-${kind}`}
                className={`rounded border-2 p-2.5 flex flex-col justify-between gap-2 ${
                  liveState.status === 'dormant'
                    ? 'bg-[#e5e7eb] border-[#6b7280]'
                    : liveState.status === 'ready'
                      ? 'bg-[#e3f5d5] border-[#4b8a2e]'
                      : 'bg-[#faebd0] border-[#b57a42]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="pixel-font text-[11px] font-bold flex items-center gap-1.5">
                        <span className="text-base">{def.emoji}</span>
                        <span>{def.name}</span>
                      </div>
                      <div className="text-[10.5px] text-[#5e3414]">
                        Produces {prodDef?.emoji} {prodDef?.name} every {formatDuration(def.cycleSeconds)}
                      </div>
                    </div>
                    {pen.built && (
                      <span className="pixel-font text-[9px] px-1.5 py-0.5 rounded bg-[#f5e3c3] border border-[#9e6e3e] font-bold">
                        {pen.animalCount}/{pen.maxAnimals} {def.animalName}s
                      </span>
                    )}
                  </div>

                  {!pen.built ? (
                    <div className="mt-2 pt-2 border-t border-[#d8b483] text-[10.5px]">
                      <div className="font-bold text-[#4a2610]">
                        Requires Lv {def.unlockLevel} + Repaired Barn ({def.initialAnimals}{' '}
                        {def.animalName}s included)
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1 font-bold">
                        <span className={profile.farmBucks >= def.buildCostBucks ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                          💵 {def.buildCostBucks} B
                        </span>
                        <span className={profile.wood >= def.buildCostWood ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                          🪵 {def.buildCostWood} Wd
                        </span>
                        <span className={plankQty >= def.buildCostPlanks ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                          🪵 {def.buildCostPlanks} Planks
                        </span>
                        <span className={stoneQty >= def.buildCostStone ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                          🪨 {def.buildCostStone} Stone
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 pt-2 border-t border-[#d8b483] flex flex-col gap-1 text-[10.5px]">
                      <div className="flex items-center justify-between">
                        <span>
                          Feed: {feedDef?.emoji} {feedDef?.name} ({feedOwned} owned)
                        </span>
                        <span className={profile.water >= def.waterCost ? 'text-[#1c4b82] font-bold' : 'text-[#8c1d18] font-bold'}>
                          💧 {def.waterCost.toFixed(1)} W
                        </span>
                      </div>
                      <div className="font-bold text-[#4a2610]">
                        Status:{' '}
                        {liveState.status === 'idle'
                          ? 'Hungry (Ready to feed)'
                          : liveState.status === 'producing'
                            ? `Producing (${formatDuration(liveState.remainingSeconds)})`
                            : liveState.status === 'ready'
                              ? `Ready! (+${pen.animalCount} ${prodDef?.name})`
                              : `Dormant (Needs Tonic: ${tonicQty} owned)`}
                      </div>
                    </div>
                  )}
                </div>

                {!pen.built ? (
                  <button
                    type="button"
                    data-testid={`build-pen-${kind}`}
                    disabled={busy || !canBuild}
                    onClick={() => onBuildPen(kind)}
                    className="zone-chip active pixel-font w-full py-1.5 text-[10px] font-bold disabled:opacity-40"
                  >
                    {!profile.barnRepaired
                      ? 'Repair Barn First'
                      : profile.level < def.unlockLevel
                        ? `🔒 Unlocks Lv ${def.unlockLevel}`
                        : `🏗 Build ${def.name}`}
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {liveState.status === 'idle' && (
                      <button
                        type="button"
                        data-testid={`feed-pen-${kind}`}
                        disabled={busy || feedOwned < 1 || profile.water < def.waterCost}
                        onClick={() => onFeedPen(kind)}
                        className="zone-chip active pixel-font flex-1 py-1.5 text-[10px] font-bold disabled:opacity-40"
                      >
                        🌾 Feed &amp; Water
                      </button>
                    )}
                    {liveState.status === 'producing' && (
                      <div className="zone-chip pixel-font flex-1 py-1.5 text-[10px] font-bold text-center opacity-80">
                        ⏳ {formatDuration(liveState.remainingSeconds)}
                      </div>
                    )}
                    {liveState.status === 'ready' && (
                      <button
                        type="button"
                        data-testid={`collect-pen-${kind}`}
                        disabled={busy}
                        onClick={() => onCollectPen(kind)}
                        className="zone-chip active pixel-font flex-1 py-1.5 text-[10px] font-bold"
                      >
                        ✓ Collect {pen.animalCount}× {prodDef?.emoji}
                      </button>
                    )}
                    {liveState.status === 'dormant' && (
                      <button
                        type="button"
                        data-testid={`revive-pen-${kind}`}
                        disabled={busy || tonicQty < 1}
                        onClick={() => onRevivePen(kind)}
                        className="zone-chip active pixel-font flex-1 py-1.5 text-[10px] font-bold disabled:opacity-40"
                      >
                        🧪 Revive (Tonic: {tonicQty})
                      </button>
                    )}
                    {pen.animalCount < pen.maxAnimals && (
                      <button
                        type="button"
                        data-testid={`buy-animal-${kind}`}
                        disabled={busy || profile.farmBucks < def.extraAnimalCostBucks}
                        onClick={() => onBuyAnimal(kind)}
                        className="zone-chip pixel-font px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-40"
                      >
                        +{def.animalName} ({def.extraAnimalCostBucks} B)
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
