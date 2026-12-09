import { ITEM_DEFS, type CropId, type ProfileSnapshot, type TruckOrderSnapshot } from '@valleyyield/shared';

interface OrderBoardModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onDeliverOrder: (orderId: string, itemKey?: string) => void;
  onRerollOrder: (orderId: string) => void;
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

function getOrderCardAction(
  profile: ProfileSnapshot,
  order: TruckOrderSnapshot,
  loadingOrderId: string | null,
) {
  const lockedByOther = loadingOrderId !== null && loadingOrderId !== order.id;
  let totalRequired = 0;
  let totalDelivered = 0;
  let totalDeliverableNow = 0;
  let missingAfterDelivery = 0;

  for (const item of order.items) {
    totalRequired += item.requiredQty;
    totalDelivered += item.deliveredQty;
    const needed = Math.max(0, item.requiredQty - item.deliveredQty);
    const owned = getOwnedQty(profile, item.itemKey);
    const deliverable = Math.min(needed, owned);
    totalDeliverableNow += deliverable;
    missingAfterDelivery += needed - deliverable;
  }

  return {
    lockedByOther,
    totalRequired,
    totalDelivered,
    totalDeliverableNow,
    canCompleteNow: totalDeliverableNow > 0 && missingAfterDelivery === 0,
    canReroll: order.status === 'open' && totalDelivered === 0 && !lockedByOther,
    cropIds: order.items.map((it) => it.cropId).filter((c): c is CropId => c !== null),
  };
}

export function OrderBoardModal({
  profile,
  busy,
  onClose,
  onDeliverOrder,
  onRerollOrder,
}: OrderBoardModalProps) {
  const activeLoadingOrder = profile.truckOrders.find((o) => o.status === 'loading') ?? null;
  const loadingOrderId = activeLoadingOrder ? activeLoadingOrder.id : null;

  return (
    <div
      data-testid="order-board-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[740px] max-h-[90%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>📋</span>
              <span>VALLEY ORDER BOARD &amp; DELIVERY TRUCK</span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5">
              Pack orders onto the truck. Truck only departs once every item in the contract is loaded.
            </div>
          </div>
          <button
            type="button"
            data-testid="close-order-board-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Truck Status Banner */}
        <div
          data-testid="truck-status-banner"
          className={`px-3 py-2 rounded border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
            activeLoadingOrder
              ? 'bg-[#fff3cd] border-[#d49a1a] text-[#5c3d00]'
              : 'bg-[#faebd0] border-[#b57a42] text-[#4a2610]'
          }`}
        >
          {activeLoadingOrder ? (
            <>
              <span className="font-bold">
                🚚 Truck Loading: {activeLoadingOrder.buyerName} — finish loading all items so the
                truck can depart!
              </span>
              <span className="pixel-font text-[9.5px] font-bold px-2 py-0.5 rounded bg-[#f59e0b]/20 border border-[#b45309]">
                PARKED AT BAY
              </span>
            </>
          ) : (
            <>
              <span>
                🚚 Delivery Truck is parked and ready! Pick any of the {profile.truckOrders.length}{' '}
                rotating orders below.
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="order-hot-streak-badge"
                  className={`pixel-font text-[9.5px] font-bold px-2 py-0.5 rounded border ${
                    (profile.orderStreak + 1) % 3 === 0
                      ? 'bg-[#fed7aa] border-[#c2410c] text-[#9a3412]'
                      : 'bg-[#f5e3c3] border-[#9e6e3e] text-[#5e3414]'
                  }`}
                >
                  🔥 Streak: {profile.orderStreak}
                  {(profile.orderStreak + 1) % 3 === 0
                    ? ' (NEXT: +30% B & +25% XP!)'
                    : ` (${3 - (profile.orderStreak % 3)} to bonus)`}
                </span>
                <span className="pixel-font text-[9.5px] font-bold text-[#784812]">
                  ⭐ PREMIUM = WATER-SCALED HG
                </span>
              </div>
            </>
          )}
        </div>

        {/* Orders Grid */}
        <div className="wood-inner p-2.5 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {profile.truckOrders.map((order) => {
            const action = getOrderCardAction(profile, order, loadingOrderId);
            const pct =
              action.totalRequired > 0
                ? Math.round((action.totalDelivered / action.totalRequired) * 100)
                : 0;

            return (
              <div
                key={order.id}
                data-testid={`truck-order-card-${order.slotIndex}`}
                className={`rounded border-2 p-2.5 flex flex-col justify-between gap-2 ${
                  order.isPremium
                    ? 'bg-[#fff8dc] border-[#d99b1e]'
                    : 'bg-[#faebd0] border-[#b57a42]'
                } ${action.lockedByOther ? 'opacity-65' : ''}`}
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="pixel-font text-[10px] font-bold leading-tight">
                        {order.buyerName}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                        {order.isPremium ? (
                          <span className="pixel-font text-[8.5px] px-1.5 py-0.5 rounded bg-[#fde68a] border border-[#b45309] text-[#78350f] font-bold">
                            ⭐ PREMIUM
                          </span>
                        ) : (
                          <span className="pixel-font text-[8.5px] px-1.5 py-0.5 rounded bg-[#e8d5b5] border border-[#9e6e3e] text-[#5e3414]">
                            STANDARD
                          </span>
                        )}
                        {order.status === 'loading' && (
                          <span className="pixel-font text-[8.5px] px-1.5 py-0.5 rounded bg-[#bae6fd] border border-[#0284c7] text-[#075985] font-bold">
                            LOADING {pct}%
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`reroll-order-btn-${order.slotIndex}`}
                      disabled={busy || !action.canReroll}
                      onClick={() => onRerollOrder(order.id)}
                      title={
                        action.canReroll
                          ? 'Skip & rotate to a new order'
                          : 'Cannot skip once items are loaded'
                      }
                      className="zone-chip pixel-font px-1.5 py-0.5 text-[9px] font-bold disabled:opacity-35"
                    >
                      🔄 Skip
                    </button>
                  </div>

                  {/* Required Items */}
                  <div className="flex flex-col gap-1 bg-[#f2dfc0]/75 border border-[#c79863] rounded p-1.5">
                    {order.items.map((item) => {
                      const owned = getOwnedQty(profile, item.itemKey);
                      const remaining = Math.max(0, item.requiredQty - item.deliveredQty);
                      const done = remaining === 0;
                      const canLoadSingle =
                        !busy && !action.lockedByOther && !done && owned > 0;
                      const emoji = ITEM_DEFS[item.itemKey]?.emoji ?? ITEM_EMOJIS[item.itemKey] ?? '📦';

                      return (
                        <div
                          key={item.itemKey}
                          className="flex items-center justify-between gap-1 text-[11px]"
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <span>{emoji}</span>
                            <span className={`font-semibold truncate ${done ? 'line-through opacity-60' : ''}`}>
                              {item.label}
                            </span>
                            <span
                              className={`pixel-font text-[9.5px] font-bold ${
                                done
                                  ? 'text-[#286e18]'
                                  : owned >= remaining
                                    ? 'text-[#3d210f]'
                                    : 'text-[#8c1d18]'
                              }`}
                            >
                              {item.deliveredQty}/{item.requiredQty}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[9.5px] text-[#5e3414]">({owned})</span>
                            {!done && order.items.length > 1 && (
                              <button
                                type="button"
                                data-testid={`load-item-btn-${order.slotIndex}-${item.itemKey}`}
                                disabled={!canLoadSingle}
                                onClick={() => onDeliverOrder(order.id, item.itemKey)}
                                className="zone-chip pixel-font px-1.5 py-0.5 text-[8.5px] font-bold disabled:opacity-35"
                              >
                                +Load
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Rewards & Send Action */}
                <div className="flex flex-col gap-1.5 pt-1 border-t border-[#c79863]">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-bold">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[#2f6e18]">💵 +{order.rewardBucks} B</span>
                      <span className="text-[#1d4ed8]">✨ +{order.rewardXp} XP</span>
                      {order.isPremium && order.rewardGold > 0 && (
                        <span className="text-[#9e6804]">🪙 +{order.rewardGold.toFixed(2)} HG</span>
                      )}
                    </div>
                    {order.isPremium && (
                      <span
                        className="text-[9px] font-normal text-[#784812]"
                        title="Harvest Gold strictly capped to Water embedded in goods"
                      >
                        💧 {order.embeddedWater.toFixed(2)} W
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid={`deliver-order-btn-${order.slotIndex}`}
                    disabled={busy || action.lockedByOther || action.totalDeliverableNow === 0}
                    onClick={() => onDeliverOrder(order.id)}
                    className={`zone-chip pixel-font w-full py-1.5 font-bold disabled:opacity-40 ${
                      action.canCompleteNow ? 'active' : ''
                    }`}
                  >
                    {action.lockedByOther
                      ? '🚚 Finish Active Truck'
                      : action.canCompleteNow
                        ? '🚚 Send Truck!'
                        : action.totalDeliverableNow > 0
                          ? `📦 Load Available (${action.totalDeliverableNow})`
                          : 'Need Items'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
