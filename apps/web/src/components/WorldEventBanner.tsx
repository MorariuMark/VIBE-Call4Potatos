import { ITEM_DEFS, type ProfileSnapshot } from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface WorldEventBannerProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClaimEvent: (eventId: string) => void;
  onBuyMerchantOffer: (eventId: string, offerId: string) => void;
}

export function WorldEventBanner({
  profile,
  busy,
  onClaimEvent,
  onBuyMerchantOffer,
}: WorldEventBannerProps) {
  const evt = profile.worldEvent;
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [deltaSec, setDeltaSec] = useState(0);

  useEffect(() => {
    setDeltaSec(0);
    if (!evt) {
      setMerchantOpen(false);
      return;
    }
    const id = window.setInterval(() => setDeltaSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [evt?.id, profile.serverTimeMs]);

  if (!evt) return null;

  const remSec = Math.max(0, evt.remainingSeconds - deltaSec);
  const remLabel = remSec >= 60 ? `${Math.ceil(remSec / 60)}m` : `${remSec}s`;

  return (
    <>
      <div
        data-testid="world-event-banner"
        className="pointer-events-auto absolute bottom-[84px] sm:bottom-auto sm:top-[128px] left-1/2 -translate-x-1/2 z-30 wood-panel px-3 py-1.5 flex items-center gap-2.5 max-w-[94%] shadow-lg"
      >
        <div className="text-[10.5px] leading-tight">
          <div className="pixel-font font-bold text-[#3d210f]">
            {evt.title}{' '}
            <span className="text-[#78350f] font-normal">({remLabel})</span>
          </div>
          <div className="text-[10px] text-[#5e3414] hidden sm:block">{evt.description}</div>
        </div>

        {evt.eventType === 'traveling_merchant' ? (
          <button
            type="button"
            data-testid="open-merchant-event-btn"
            onClick={() => setMerchantOpen(true)}
            className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold shrink-0"
          >
            🧳 Open Wagon
          </button>
        ) : (
          <button
            type="button"
            data-testid="claim-world-event-btn"
            disabled={busy}
            onClick={() => onClaimEvent(evt.id)}
            className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold shrink-0 disabled:opacity-40"
          >
            {evt.eventType === 'rain_cloud'
              ? '💧 Collect +0.50 W'
              : profile.farmBeauty.scarecrowCount > 0
                ? '🎃 Scarecrow Repel!'
                : '🐦 Shoo Crows!'}
          </button>
        )}
      </div>

      {merchantOpen && evt.eventType === 'traveling_merchant' && (
        <div
          data-testid="merchant-event-modal"
          className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
        >
          <div className="wood-panel w-full max-w-[460px] max-h-[85%] flex flex-col p-3 gap-2.5 text-[#3d210f]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="pixel-font text-xs font-bold">🧳 TRAVELING MERCHANT WAGON</div>
                <div className="text-[11px] text-[#5e3414]">
                  Rare Farm Bucks bundles • Balance: <b>{profile.farmBucks} B</b>
                </div>
              </div>
              <button
                type="button"
                data-testid="close-merchant-event-btn"
                onClick={() => setMerchantOpen(false)}
                className="zone-chip pixel-font px-2 py-1 font-bold"
              >
                ✕ CLOSE
              </button>
            </div>

            <div className="wood-inner p-2.5 overflow-y-auto flex flex-col gap-2 text-xs">
              {(evt.offers ?? []).map((offer) => {
                const canAfford = profile.farmBucks >= offer.costBucks;
                return (
                  <div
                    key={offer.id}
                    className="rounded border border-[#b57a42] bg-[#faebd0] p-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="pixel-font text-[10.5px] font-bold">{offer.title}</div>
                      <div className="text-[10.5px] text-[#5e3414]">
                        {offer.rewards
                          .map((r) => `${r.quantity}× ${ITEM_DEFS[r.itemKey]?.name ?? r.itemKey}`)
                          .join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`merchant-buy-${offer.id}`}
                      disabled={busy || offer.purchased || !canAfford}
                      onClick={() => onBuyMerchantOffer(evt.id, offer.id)}
                      className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold shrink-0 disabled:opacity-40"
                    >
                      {offer.purchased ? '✓ Sold Out' : `Buy (${offer.costBucks} B)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
