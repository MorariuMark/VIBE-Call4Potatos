import { useEffect, useState } from 'react';

interface StubAdOverlayProps {
  title: string;
  watchSeconds: number;
  providerLabel?: string;
  busy?: boolean;
  onClaim: () => void;
  onCancel: () => void;
}

/**
 * Local GPT-compliant rewarded video stub overlay (5s countdown, zero Google ad SDKs).
 */
export function StubAdOverlay({
  title,
  watchSeconds,
  providerLabel = 'GPT Partner Partner-Safe Ad Stub (v1.0)',
  busy = false,
  onClaim,
  onCancel,
}: StubAdOverlayProps) {
  const [remaining, setRemaining] = useState(Math.max(1, Math.ceil(watchSeconds)));

  useEffect(() => {
    setRemaining(Math.max(1, Math.ceil(watchSeconds)));
    const id = window.setInterval(() => {
      setRemaining((r) => Math.max(0, r - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [watchSeconds]);

  return (
    <div
      data-testid="stub-ad-overlay"
      className="pointer-events-auto fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
    >
      <div className="wood-panel max-w-[420px] w-full p-4 flex flex-col gap-3 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div className="pixel-font text-xs font-bold">📺 SPONSORED REWARDED VIDEO</div>
          <span className="pixel-font text-[9.5px] px-2 py-0.5 rounded bg-[#14233b] text-[#9be4ff] font-bold">
            {remaining > 0 ? `${remaining}s` : 'READY'}
          </span>
        </div>

        <div className="rounded-lg border-2 border-[#122d52] bg-gradient-to-br from-[#1b365d] to-[#2b588c] p-5 flex flex-col items-center text-center gap-2 text-white shadow-inner">
          <div className="text-3xl">🎬</div>
          <div className="pixel-font text-xs font-bold text-[#fde047]">{title}</div>
          <div className="text-[11px] text-[#cfe8ff]">{providerLabel}</div>
          <div className="w-full h-2.5 rounded-full bg-[#0d1f36] overflow-hidden mt-1 border border-[#4f84c4]/50">
            <div
              className="h-full bg-[#4ade80] transition-all duration-700"
              style={{
                width: `${Math.min(100, Math.round(((watchSeconds - remaining) / Math.max(1, watchSeconds)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="zone-chip pixel-font px-3 py-1.5 text-[10.5px] font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="stub-ad-claim-btn"
            disabled={busy || remaining > 0}
            onClick={onClaim}
            className="zone-chip active pixel-font px-4 py-1.5 text-[10.5px] font-bold disabled:opacity-40"
          >
            {remaining > 0 ? `Watch ${remaining}s...` : '✓ Claim Reward'}
          </button>
        </div>
      </div>
    </div>
  );
}
