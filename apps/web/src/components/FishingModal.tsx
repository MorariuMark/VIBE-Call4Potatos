import type { CastFishingResponse, ProfileSnapshot } from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface FishingModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onCastLine: (timingScore: number) => Promise<CastFishingResponse | null>;
}

export function FishingModal({ profile, busy, onClose, onCastLine }: FishingModalProps) {
  const { fishing } = profile;
  const [cursor, setCursor] = useState(50);
  const [lastCatchText, setLastCatchText] = useState<string | null>(null);

  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => {
      const elapsed = (performance.now() - start) / 1000;
      const pct = Math.round(((Math.sin(elapsed * 3.1) + 1) / 2) * 100);
      setCursor(pct);
    }, 50);
    return () => window.clearInterval(id);
  }, []);

  const timingScore = Math.max(0, Math.round(100 - Math.abs(cursor - 50) * 2));

  return (
    <div
      data-testid="fishing-modal"
      role="dialog"
      aria-modal="true"
      aria-label="River Dock Fishing"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="wood-panel w-full max-w-[560px] max-h-[85vh] flex flex-col p-3 sm:p-4 gap-3 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#4a2610]">
              🎣 RIVER DOCK FISHING
            </div>
            <div className="text-[11px] text-[#6b3a1b]">
              Catch River Fish &amp; Driftwood for Bucks, XP &amp; Seasonal Points (0 Gold)
            </div>
          </div>
          <button
            type="button"
            data-testid="close-fishing-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 text-[10px]"
          >
            ✕ Close
          </button>
        </div>

        <div className="bg-[#d7f0ff] border-2 border-[#2864b8] rounded p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#123d73]">
            <span>Daily Casts: {fishing.castsToday} / {fishing.dailyCap}</span>
            <span>Seasonal Pts: {profile.seasonalEvent.points} ★</span>
          </div>

          <div className="relative h-6 rounded-full bg-[#1b3a63] border-2 border-[#0e2340] overflow-hidden">
            <div className="absolute inset-y-0 left-[38%] right-[38%] bg-[#4ade80]/45 border-x border-[#86efac]" />
            <div
              className="absolute inset-y-0 w-2 bg-[#fde047] shadow"
              style={{ left: `calc(${cursor}% - 4px)` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#123d73]">
              Timing Bonus Accuracy: <b>{timingScore}%</b>
            </span>
            <button
              type="button"
              data-testid="fishing-reel-btn"
              disabled={busy || !fishing.ready}
              onClick={() => {
                void onCastLine(timingScore).then((res) => {
                  if (!res) return;
                  const woodBit = res.woodGained > 0 ? `, +${res.woodGained} Wood` : '';
                  setLastCatchText(
                    `Caught ${res.catchItem.label}! (+${res.bucksGained} B, +${res.xpGained} XP${woodBit}, +2 Season Pts)`,
                  );
                });
              }}
              className={`pixel-font px-4 py-2 rounded text-[10.5px] font-bold border min-h-[44px] ${
                fishing.ready
                  ? 'bg-[#2a7b4f] hover:bg-[#359460] border-[#184d31] text-white'
                  : 'bg-[#cbd5e1] border-[#64748b] text-[#334155] cursor-not-allowed'
              }`}
            >
              {fishing.castsRemaining <= 0
                ? 'Daily Cap Full'
                : !fishing.ready
                  ? `⏳ Wait ${fishing.remainingSeconds}s`
                  : '🎣 Cast & Reel!'}
            </button>
          </div>
        </div>

        {lastCatchText && (
          <div
            data-testid="fishing-last-catch"
            className="pixel-font text-[10px] px-3 py-2 rounded bg-[#dcfce7] border border-[#16a34a] text-[#14532d] font-bold"
          >
            ✨ {lastCatchText}
          </div>
        )}

        <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5 overflow-y-auto">
          <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
            RIVER CATCH TABLE
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
            {fishing.table.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between bg-[#fff7e8] border border-[#d6b180] rounded px-2.5 py-1.5"
              >
                <span className="font-semibold">{c.label}</span>
                <span className="font-mono text-[#5a2f15] font-bold">
                  {c.weight}% • {c.baseBucks}B{c.wood > 0 ? `/${c.wood}🪵` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
