import type { OfflineSummarySnapshot } from '@valleyyield/shared';

interface OfflineSummaryModalProps {
  summary: OfflineSummarySnapshot;
  busy: boolean;
  onAcknowledge: () => void;
}

function formatAwayDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.max(1, Math.floor((seconds % 3600) / 60));
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function OfflineSummaryModal({
  summary,
  busy,
  onAcknowledge,
}: OfflineSummaryModalProps) {
  return (
    <div
      data-testid="offline-summary-modal"
      role="dialog"
      aria-modal="true"
      aria-label="While You Were Away Summary"
      className="pointer-events-auto absolute inset-0 z-50 bg-black/60 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[440px] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div>
          <div className="pixel-font text-xs sm:text-sm font-bold">
            ☀️ WHILE YOU WERE AWAY ({formatAwayDuration(summary.awaySeconds)})
          </div>
          <div className="text-[11px] text-[#5e3414]">
            Your valley kept humming quietly! Here is what changed:
          </div>
        </div>

        <div className="wood-inner p-2.5 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded border border-[#b57a42] bg-[#faebd0] p-2">
            <div className="text-[10px] text-[#6b4325] font-semibold">🌾 Crops Matured</div>
            <div className="pixel-font text-xs font-bold text-[#1f5e16]">
              {summary.cropsMatured} ready
            </div>
            {summary.cropsWithered > 0 && (
              <div className="text-[10px] text-[#991b1b]">{summary.cropsWithered} withered</div>
            )}
          </div>

          <div className="rounded border border-[#b57a42] bg-[#faebd0] p-2">
            <div className="text-[10px] text-[#6b4325] font-semibold">🏭 Crafts &amp; Orchard</div>
            <div className="pixel-font text-xs font-bold">
              {summary.productionReady + summary.orchardReady} ready
            </div>
          </div>

          <div className="rounded border border-[#b57a42] bg-[#faebd0] p-2">
            <div className="text-[10px] text-[#6b4325] font-semibold">🐄 Animal Pens</div>
            <div className="pixel-font text-xs font-bold">
              {summary.animalsReady} ready
            </div>
            {summary.animalsDormant > 0 && (
              <div className="text-[10px] text-[#991b1b]">{summary.animalsDormant} dormant</div>
            )}
          </div>

          <div className="rounded border border-[#b57a42] bg-[#faebd0] p-2">
            <div className="text-[10px] text-[#6b4325] font-semibold">🏪 Stand &amp; Barrel</div>
            <div className="pixel-font text-xs font-bold text-[#1f5e16]">
              {summary.standSoldBucks > 0 ? `+${summary.standSoldBucks} B sold` : `${summary.rainBarrelStoredWater.toFixed(1)}W Barrel`}
            </div>
            {summary.standSoldBucks > 0 && (
              <div className="text-[10px] text-[#1c4b82]">
                🛢️ {summary.rainBarrelStoredWater.toFixed(1)}/{summary.rainBarrelCapacity} W
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="ack-offline-summary-btn"
          disabled={busy}
          onClick={onAcknowledge}
          className="zone-chip active pixel-font py-1.5 px-3 font-bold text-xs self-end disabled:opacity-40"
        >
          ✓ Welcome Back!
        </button>
      </div>
    </div>
  );
}
