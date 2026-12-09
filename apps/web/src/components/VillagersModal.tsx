import { ITEM_DEFS, type ProfileSnapshot } from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface VillagersModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onFulfillVisitor: (visitorId: string) => void;
  onDismissVisitor: (visitorId: string) => void;
}

export function VillagersModal({
  profile,
  busy,
  onClose,
  onFulfillVisitor,
  onDismissVisitor,
}: VillagersModalProps) {
  const [deltaSec, setDeltaSec] = useState(0);
  useEffect(() => {
    setDeltaSec(0);
    const id = window.setInterval(() => setDeltaSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [profile.serverTimeMs]);

  return (
    <div
      data-testid="villagers-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[500px] max-h-[86%] flex flex-col p-3 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold">
              🧑‍🌾 HOMESTEAD GATE VISITORS ({profile.visitors.length})
            </div>
            <div className="text-[11px] text-[#5e3414]">
              Trade harvests directly with neighbors for instant Farm Bucks & XP!
            </div>
          </div>
          <button
            type="button"
            data-testid="close-villagers-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="wood-inner p-2.5 overflow-y-auto flex-1 flex flex-col gap-2 text-xs">
          {profile.visitors.length === 0 ? (
            <div className="p-4 text-center text-[#6b4325]">
              The homestead path is quiet right now. Check back soon!
            </div>
          ) : (
            profile.visitors.map((v) => {
              const itemDef = ITEM_DEFS[v.itemKey];
              const owned = profile.inventory[v.itemKey] ?? 0;
              const canFulfill = owned >= v.quantity;
              const remSec = Math.max(0, v.remainingSeconds - deltaSec);
              const mins = Math.ceil(remSec / 60);
              return (
                <div
                  key={v.id}
                  data-testid={`visitor-card-${v.id}`}
                  className="rounded border-2 border-[#a86c32] bg-[#faebd0] p-2.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-8 h-8 rounded-full border-2 border-[#3d210f] flex items-center justify-center text-base shrink-0"
                        style={{ backgroundColor: `${v.accentHex}22` }}
                      >
                        {v.emoji}
                      </span>
                      <div>
                        <div className="pixel-font text-[10.5px] font-bold">{v.name}</div>
                        <div className="text-[10px] text-[#6b4325]">Leaves in ~{mins}m</div>
                      </div>
                    </div>
                    <div className="text-right font-bold text-[#1f5e16] text-[11px]">
                      +{v.rewardBucks} B • +{v.rewardXp} XP
                    </div>
                  </div>

                  <div className="text-[11px] italic text-[#5e3414]">“{v.dialogue}”</div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#d8bd96]">
                    <div className="font-semibold">
                      Wants:{' '}
                      <span className="font-bold">
                        {v.quantity}× {itemDef?.name ?? v.itemKey}
                      </span>{' '}
                      <span className={canFulfill ? 'text-[#1f5e16]' : 'text-[#991b1b]'}>
                        (Have {owned})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`dismiss-visitor-${v.id}`}
                        disabled={busy}
                        onClick={() => onDismissVisitor(v.id)}
                        className="zone-chip pixel-font px-2 py-1 text-[9.5px] font-bold text-[#7f1d1d]"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        data-testid={`fulfill-visitor-${v.id}`}
                        disabled={busy || !canFulfill}
                        onClick={() => onFulfillVisitor(v.id)}
                        className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold disabled:opacity-40"
                      >
                        ✓ Trade
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
