import {
  CROP_CONFIGS,
  CROP_TO_SEED_RATIOS,
  ITEM_DEFS,
  ROADSIDE_MAX_SLOTS,
  calculateStandPriceBounds,
  calculateStandSaleSeconds,
  getCropAverageMetrics,
  getMaxSeedConversionBatches,
  type CropId,
  type ItemDef,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { useEffect, useMemo, useState } from 'react';

interface MarketModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onBuySeeds: (cropId: CropId, quantity: number) => void;
  onSellCrop: (cropId: CropId, quantity: number, currency: 'bucks' | 'gold') => void;
  onSellItem?: (itemKey: string, quantity: number, currency: 'bucks' | 'gold') => void;
  onConvertCropToSeeds: (cropId: CropId, batches: number) => void;
  onListStandItem?: (
    slotIndex: number,
    itemKey: string,
    quantity: number,
    pricePerUnitBucks: number,
  ) => void;
  onCollectStandSlot?: (slotIndex: number) => void;
  onCancelStandSlot?: (slotIndex: number) => void;
}

type MarketTab = 'buy' | 'sell' | 'stand';

const CROP_BADGES: Record<CropId, { emoji: string; accent: string }> = {
  wheat: { emoji: '🌾', accent: 'bg-[#f8e39b] border-[#c4922c]' },
  potato: { emoji: '🥔', accent: 'bg-[#ead2ad] border-[#9e6b36]' },
  tomato: { emoji: '🍅', accent: 'bg-[#fad0c8] border-[#c43a2b]' },
  carrot: { emoji: '🥕', accent: 'bg-[#fde0ba] border-[#cf6715]' },
  strawberry: { emoji: '🍓', accent: 'bg-[#fbcfe8] border-[#db2777]' },
  corn: { emoji: '🌽', accent: 'bg-[#fcf0a6] border-[#bfa017]' },
  pumpkin: { emoji: '🎃', accent: 'bg-[#ffd8b8] border-[#c45b16]' },
  sugarcane: { emoji: '🎋', accent: 'bg-[#d9f99d] border-[#65a30d]' },
  golden_berry: { emoji: '✨', accent: 'bg-[#fff2a6] border-[#d4a418]' },
  cotton: { emoji: '☁️', accent: 'bg-[#f1f5f9] border-[#64748b]' },
  sunflower: { emoji: '🌻', accent: 'bg-[#fef08a] border-[#ca8a04]' },
};

const BUY_QUANTITIES = [1, 5, 10] as const;

function formatGrowthDuration(seconds: number): string {
  if (seconds >= 3600) {
    const hours = seconds / 3600;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `${minutes}m`;
}

export function MarketModal({
  profile,
  busy,
  onClose,
  onBuySeeds,
  onSellCrop,
  onSellItem,
  onConvertCropToSeeds,
  onListStandItem,
  onCollectStandSlot,
  onCancelStandSlot,
}: MarketModalProps) {
  const [tab, setTab] = useState<MarketTab>('buy');
  const [standItemKey, setStandItemKey] = useState<string>('crop:wheat');
  const [standQty, setStandQty] = useState<number>(1);
  const [standPrice, setStandPrice] = useState<number>(5);
  const [standDeltaSec, setStandDeltaSec] = useState<number>(0);

  useEffect(() => {
    setStandDeltaSec(0);
    const id = window.setInterval(() => setStandDeltaSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [profile.serverTimeMs]);

  const crops = useMemo(() => Object.values(CROP_CONFIGS), []);

  const harvestedEntries = useMemo(
    () =>
      crops
        .map((crop) => ({
          crop,
          qty: Math.max(0, Math.floor(profile.inventory[`crop:${crop.id}`] ?? 0)),
        }))
        .filter((entry) => entry.qty > 0),
    [crops, profile.inventory],
  );

  const otherSellableEntries = useMemo(() => {
    const out: Array<{ item: ItemDef; qty: number }> = [];
    for (const def of Object.values(ITEM_DEFS)) {
      if (!def.sellable || def.key.startsWith('crop:')) continue;
      const qty = Math.max(0, Math.floor(profile.inventory[def.key] ?? 0));
      if (qty > 0) out.push({ item: def, qty });
    }
    return out;
  }, [profile.inventory]);

  const totalHarvestUnits = useMemo(
    () =>
      harvestedEntries.reduce((sum, entry) => sum + entry.qty, 0) +
      otherSellableEntries.reduce((sum, entry) => sum + entry.qty, 0),
    [harvestedEntries, otherSellableEntries],
  );

  const allSellableEntries = useMemo(() => {
    const out: Array<{ itemKey: string; name: string; baseBucks: number; qty: number }> = [];
    for (const e of harvestedEntries) {
      out.push({
        itemKey: `crop:${e.crop.id}`,
        name: e.crop.name,
        baseBucks: e.crop.sellBucksPerUnit,
        qty: e.qty,
      });
    }
    for (const o of otherSellableEntries) {
      out.push({
        itemKey: o.item.key,
        name: o.item.name,
        baseBucks: o.item.sellBucksPerUnit,
        qty: o.qty,
      });
    }
    return out;
  }, [harvestedEntries, otherSellableEntries]);

  const activeStandEntry =
    allSellableEntries.find((e) => e.itemKey === standItemKey) ?? allSellableEntries[0] ?? null;

  useEffect(() => {
    if (activeStandEntry) {
      if (activeStandEntry.itemKey !== standItemKey) {
        setStandItemKey(activeStandEntry.itemKey);
      }
      setStandQty((q) => Math.max(1, Math.min(q, activeStandEntry.qty)));
      const b = calculateStandPriceBounds(activeStandEntry.baseBucks);
      setStandPrice((p) => (p < b.min || p > b.max ? activeStandEntry.baseBucks : p));
    }
  }, [activeStandEntry, standItemKey]);

  const usedShedFromCrops = profile.shedUsed;

  return (
    <div
      data-testid="market-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[600px] max-h-[90%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>🏪</span>
              <span>VILLAGE MARKET</span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5">
              Buy crop seeds &amp; sell your valley harvest
            </div>
          </div>

          <button
            type="button"
            data-testid="close-market-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Live Balances & Shed Usage */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="px-2.5 py-1 rounded bg-[#faebd0] border border-[#b57a42] font-bold">
            💵 Farm Bucks: <span className="text-[#2f6e18]">{profile.farmBucks} B</span>
          </div>
          <div className="px-2.5 py-1 rounded bg-[#faebd0] border border-[#b57a42] font-bold">
            🪙 Harvest Gold:{' '}
            <span className="text-[#9e6804]">{profile.harvestGold.toFixed(2)} HG</span>
          </div>
          <div
            className="px-2.5 py-1 rounded bg-[#faebd0] border border-[#b57a42] font-bold"
            title={`Crops use ${usedShedFromCrops} slots; total Shed usage ${profile.shedUsed}/${profile.shedCapacity}`}
          >
            📦 Shed: {profile.shedUsed}/{profile.shedCapacity}
            {usedShedFromCrops > 0 ? ` (${usedShedFromCrops} crop slots)` : ''}
          </div>
        </div>

        {/* Buy / Sell / Stand Tabs */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="market-tab-buy"
            onClick={() => setTab('buy')}
            className={`zone-chip pixel-font py-1.5 font-bold ${tab === 'buy' ? 'active' : ''}`}
          >
            🌱 Buy Seeds
          </button>
          <button
            type="button"
            data-testid="market-tab-sell"
            onClick={() => setTab('sell')}
            className={`zone-chip pixel-font py-1.5 font-bold ${tab === 'sell' ? 'active' : ''}`}
          >
            🧺 Sell ({totalHarvestUnits})
          </button>
          <button
            type="button"
            data-testid="market-tab-stand"
            onClick={() => setTab('stand')}
            className={`zone-chip pixel-font py-1.5 font-bold ${tab === 'stand' ? 'active' : ''}`}
          >
            🏪 Stand ({profile.roadsideStand.length}/{ROADSIDE_MAX_SLOTS})
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="wood-inner p-2.5 overflow-y-auto flex-1 flex flex-col gap-2 text-xs">
          {tab === 'stand' && (
            <div className="flex flex-col gap-2">
              <div className="rounded border border-[#b57a42] bg-[#fff8dc] p-2 text-[11px] text-[#5e3414]">
                Set prices ±50% vs market base! Lower prices attract travelers faster (~90s vs ~360s).
              </div>

              {activeStandEntry && (() => {
                const bounds = calculateStandPriceBounds(activeStandEntry.baseBucks);
                const clampedPrice = Math.max(bounds.min, Math.min(bounds.max, standPrice));
                const estSec = calculateStandSaleSeconds(clampedPrice, activeStandEntry.baseBucks);
                return (
                  <div className="rounded border-2 border-[#a86c32] bg-[#faebd0] p-2.5 flex flex-col gap-2">
                    <div className="pixel-font text-[10.5px] font-bold">
                      📦 Configure New Listing
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <select
                        data-testid="stand-item-select"
                        value={activeStandEntry.itemKey}
                        onChange={(e) => {
                          const next = allSellableEntries.find((x) => x.itemKey === e.target.value);
                          if (next) {
                            setStandItemKey(next.itemKey);
                            setStandQty(Math.min(standQty, next.qty));
                            setStandPrice(next.baseBucks);
                          }
                        }}
                        className="border border-[#9e6b36] rounded px-1.5 py-1 bg-white text-[11px]"
                      >
                        {allSellableEntries.map((e) => (
                          <option key={e.itemKey} value={e.itemKey}>
                            {e.name} (×{e.qty})
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1">
                        <span className="text-[10.5px] font-bold">Qty:</span>
                        <input
                          type="number"
                          data-testid="stand-qty-input"
                          min={1}
                          max={activeStandEntry.qty}
                          value={standQty}
                          onChange={(e) =>
                            setStandQty(
                              Math.max(1, Math.min(activeStandEntry.qty, Number(e.target.value) || 1)),
                            )
                          }
                          className="w-16 border border-[#9e6b36] rounded px-1.5 py-1 bg-white text-[11px]"
                        />
                      </div>

                      <div className="flex items-center gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setStandPrice(bounds.min)}
                          className="zone-chip pixel-font px-1.5 py-0.5 text-[9px]"
                        >
                          -50% ({bounds.min}B)
                        </button>
                        <button
                          type="button"
                          onClick={() => setStandPrice(activeStandEntry.baseBucks)}
                          className="zone-chip pixel-font px-1.5 py-0.5 text-[9px]"
                        >
                          Base ({activeStandEntry.baseBucks}B)
                        </button>
                        <button
                          type="button"
                          data-testid="stand-price-max-btn"
                          onClick={() => setStandPrice(bounds.max)}
                          className="zone-chip pixel-font px-1.5 py-0.5 text-[9px]"
                        >
                          +50% ({bounds.max}B)
                        </button>
                      </div>
                    </div>
                    <div className="text-[10.5px] font-semibold text-[#5e3414]">
                      Listing @ <b>{clampedPrice} B/ea</b> = <b>{clampedPrice * standQty} B</b> total • Est. sale time: ~{estSec}s
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((slot) => {
                  const listing = profile.roadsideStand.find((s) => s.slotIndex === slot);
                  if (!listing) {
                    return (
                      <div
                        key={slot}
                        data-testid={`stand-slot-${slot}`}
                        className="rounded border-2 border-dashed border-[#b57a42] bg-[#f7ebd4] p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div className="pixel-font text-[10px] font-bold text-[#6b4325]">
                          Crate Slot #{slot + 1} (Empty)
                        </div>
                        <button
                          type="button"
                          data-testid={`stand-list-slot-${slot}`}
                          disabled={busy || !activeStandEntry || !onListStandItem}
                          onClick={() => {
                            if (!activeStandEntry) return;
                            const bounds = calculateStandPriceBounds(activeStandEntry.baseBucks);
                            const safePrice = Math.max(bounds.min, Math.min(bounds.max, standPrice));
                            onListStandItem?.(slot, activeStandEntry.itemKey, standQty, safePrice);
                          }}
                          className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold disabled:opacity-40"
                        >
                          + List Here
                        </button>
                      </div>
                    );
                  }
                  const itemDef = ITEM_DEFS[listing.itemKey];
                  const rem = Math.max(0, listing.remainingSeconds - standDeltaSec);
                  const isSold = listing.status === 'sold' || rem <= 0;
                  return (
                    <div
                      key={slot}
                      data-testid={`stand-slot-${slot}`}
                      className={`rounded border-2 p-2.5 flex flex-col justify-between gap-2 ${
                        isSold
                          ? 'border-[#4b8a2e] bg-[#e3f5d5]'
                          : 'border-[#a86c32] bg-[#faebd0]'
                      }`}
                    >
                      <div>
                        <div className="pixel-font text-[10.5px] font-bold">
                          Slot #{slot + 1}: {listing.quantity}× {itemDef?.name ?? listing.itemKey}
                        </div>
                        <div className="text-[11px] font-semibold text-[#1f5e16]">
                          Total: {listing.totalBucks} B ({listing.pricePerUnitBucks} B/ea)
                        </div>
                        <div className="text-[10px] text-[#5e3414]">
                          {isSold ? '💰 NPC Buyer Paid!' : `⏳ Traveler arrives in ~${rem}s`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isSold ? (
                          <button
                            type="button"
                            data-testid={`stand-collect-${slot}`}
                            disabled={busy}
                            onClick={() => onCollectStandSlot?.(slot)}
                            className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold flex-1"
                          >
                            💵 Collect {listing.totalBucks} B
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`stand-cancel-${slot}`}
                            disabled={busy}
                            onClick={() => onCancelStandSlot?.(slot)}
                            className="zone-chip pixel-font px-2.5 py-1 text-[9.5px] font-bold text-[#7f1d1d]"
                          >
                            Cancel & Refund
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'buy' &&
            crops.map((crop) => {
              const badge = CROP_BADGES[crop.id];
              const unlocked = profile.level >= crop.unlockLevel;
              const ownedSeeds = Math.max(
                0,
                Math.floor(profile.inventory[`seed:${crop.id}`] ?? 0),
              );
              const metrics = getCropAverageMetrics(crop.id);

              return (
                <div
                  key={crop.id}
                  data-testid={`market-buy-row-${crop.id}`}
                  className={`rounded border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    unlocked
                      ? 'bg-[#faebd0] border-[#b57a42]'
                      : 'bg-[#e8d7bc] border-[#a88c6c] opacity-85'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded border-2 flex items-center justify-center text-lg shrink-0 ${badge.accent}`}
                    >
                      {badge.emoji}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="pixel-font text-[11px] font-bold">{crop.name}</span>
                        <span
                          className={`pixel-font text-[9px] px-1.5 py-0.5 rounded border ${
                            unlocked
                              ? 'bg-[#d9f2cc] border-[#4b8a2e] text-[#285415]'
                              : 'bg-[#f5d5d0] border-[#a64034] text-[#7a1f16]'
                          }`}
                        >
                          {unlocked ? `Lv ${crop.unlockLevel}` : `🔒 Unlocks Lv ${crop.unlockLevel}`}
                        </span>
                        <span className="text-[10.5px] font-semibold text-[#5e3414]">
                          Owned: {ownedSeeds}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5e3414] mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                        <span>💵 {crop.seedCostBucks} B</span>
                        <span>💧 {crop.waterCost} W</span>
                        <span>⏱ {formatGrowthDuration(crop.growthSeconds)}</span>
                        <span>🧺 Avg Yield {metrics.avgYield}</span>
                        <span>
                          📈 Avg {metrics.avgBucks} B / {metrics.avgGold.toFixed(2)} HG
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                    {BUY_QUANTITIES.map((qty) => {
                      const totalCost = crop.seedCostBucks * qty;
                      const canBuy = !busy && unlocked && profile.farmBucks >= totalCost;
                      return (
                        <button
                          key={qty}
                          type="button"
                          data-testid={`market-buy-${crop.id}-${qty}`}
                          disabled={!canBuy}
                          onClick={() => onBuySeeds(crop.id, qty)}
                          title={`Buy ${qty} ${crop.name} seed(s) for ${totalCost} B`}
                          className="zone-chip pixel-font px-2 py-1 font-bold disabled:opacity-40"
                        >
                          +{qty} ({totalCost}B)
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

          {tab === 'sell' &&
            (harvestedEntries.length === 0 && otherSellableEntries.length === 0 ? (
              <div
                data-testid="market-sell-empty"
                className="bg-[#faebd0] border border-[#b57a42] rounded p-5 flex flex-col items-center justify-center text-center gap-2.5 my-auto"
              >
                <div className="text-2xl">🧺</div>
                <div className="pixel-font text-[11px] font-bold">
                  NO HARVESTED CROPS IN YOUR SHED
                </div>
                <div className="text-[11px] text-[#5e3414] max-w-[340px]">
                  Plant seeds on your farm plots, water them, and harvest ripe crops to sell them
                  for Farm Bucks or Harvest Gold.
                </div>
                <button
                  type="button"
                  data-testid="market-switch-to-buy-btn"
                  onClick={() => setTab('buy')}
                  className="zone-chip active pixel-font px-3 py-1.5 font-bold"
                >
                  🌱 Browse Seeds
                </button>
              </div>
            ) : (
              <>
              {harvestedEntries.map(({ crop, qty }) => {
                const badge = CROP_BADGES[crop.id];
                const totalBucks = qty * crop.sellBucksPerUnit;
                const totalGold = (qty * crop.sellGoldPerUnit).toFixed(2);
                const ratio = CROP_TO_SEED_RATIOS[crop.id];
                const maxBatches = getMaxSeedConversionBatches(crop.id, qty);

                return (
                  <div
                    key={crop.id}
                    data-testid={`market-sell-row-${crop.id}`}
                    className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-9 h-9 rounded border-2 flex items-center justify-center text-base shrink-0 ${badge.accent}`}
                        >
                          {badge.emoji}
                        </div>
                        <div>
                          <div className="pixel-font text-[11px] font-bold">
                            {crop.name} ×{qty}
                          </div>
                          <div className="text-[11px] text-[#5e3414]">
                            Unit: {crop.sellBucksPerUnit} B or {crop.sellGoldPerUnit.toFixed(2)} HG
                            {' • '}
                            Total: {totalBucks} B / {totalGold} HG
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <div className="flex flex-wrap items-center gap-1 bg-[#f2dec0] border border-[#c9965c] rounded p-1.5">
                        <span className="text-[10px] font-bold text-[#2f6e18] mr-1">💵 Bucks:</span>
                        <button
                          type="button"
                          data-testid={`market-sell-${crop.id}-bucks-1`}
                          disabled={busy || qty < 1}
                          onClick={() => onSellCrop(crop.id, 1, 'bucks')}
                          className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                        >
                          Sell 1 ({crop.sellBucksPerUnit}B)
                        </button>
                        {qty >= 5 && (
                          <button
                            type="button"
                            data-testid={`market-sell-${crop.id}-bucks-5`}
                            disabled={busy}
                            onClick={() => onSellCrop(crop.id, 5, 'bucks')}
                            className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                          >
                            Sell 5 ({5 * crop.sellBucksPerUnit}B)
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`market-sell-${crop.id}-bucks-all`}
                          disabled={busy || qty < 1}
                          onClick={() => onSellCrop(crop.id, qty, 'bucks')}
                          className="zone-chip active pixel-font px-2 py-0.5 font-bold disabled:opacity-40"
                        >
                          Sell All ({totalBucks}B)
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 bg-[#f2dec0] border border-[#c9965c] rounded p-1.5">
                        <span className="text-[10px] font-bold text-[#9e6804] mr-1">🪙 Gold:</span>
                        <button
                          type="button"
                          data-testid={`market-sell-${crop.id}-gold-1`}
                          disabled={busy || qty < 1}
                          onClick={() => onSellCrop(crop.id, 1, 'gold')}
                          className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                        >
                          Sell 1 ({crop.sellGoldPerUnit.toFixed(2)}HG)
                        </button>
                        {qty >= 5 && (
                          <button
                            type="button"
                            data-testid={`market-sell-${crop.id}-gold-5`}
                            disabled={busy}
                            onClick={() => onSellCrop(crop.id, 5, 'gold')}
                            className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                          >
                            Sell 5 ({(5 * crop.sellGoldPerUnit).toFixed(2)}HG)
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`market-sell-${crop.id}-gold-all`}
                          disabled={busy || qty < 1}
                          onClick={() => onSellCrop(crop.id, qty, 'gold')}
                          className="zone-chip active pixel-font px-2 py-0.5 font-bold disabled:opacity-40"
                        >
                          Sell All ({totalGold}HG)
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 bg-[#e8f5df] border border-[#6ca64e] rounded p-1.5">
                      <span className="text-[10.5px] font-bold text-[#285415]">
                        🌱 To Seeds ({ratio.cropsRequired} {crop.name} → {ratio.seedsProduced} Seed{ratio.seedsProduced > 1 ? 's' : ''}):
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          data-testid={`market-convert-${crop.id}-1`}
                          disabled={busy || maxBatches < 1}
                          onClick={() => onConvertCropToSeeds(crop.id, 1)}
                          className="zone-chip pixel-font px-2 py-0.5 bg-[#d9f2cc] border-[#4b8a2e] text-[#285415] font-bold disabled:opacity-40"
                        >
                          Convert 1× ({ratio.cropsRequired}→{ratio.seedsProduced})
                        </button>
                        {maxBatches >= 5 && (
                          <button
                            type="button"
                            data-testid={`market-convert-${crop.id}-5`}
                            disabled={busy}
                            onClick={() => onConvertCropToSeeds(crop.id, 5)}
                            className="zone-chip pixel-font px-2 py-0.5 bg-[#d9f2cc] border-[#4b8a2e] text-[#285415] font-bold disabled:opacity-40"
                          >
                            Convert 5× ({5 * ratio.cropsRequired}→{5 * ratio.seedsProduced})
                          </button>
                        )}
                        {maxBatches > 1 && (
                          <button
                            type="button"
                            data-testid={`market-convert-${crop.id}-max`}
                            disabled={busy}
                            onClick={() => onConvertCropToSeeds(crop.id, maxBatches)}
                            className="zone-chip pixel-font px-2 py-0.5 bg-[#4b8a2e] border-[#285415] text-white font-bold disabled:opacity-40"
                          >
                            Convert Max ({maxBatches * ratio.cropsRequired}→{maxBatches * ratio.seedsProduced})
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {otherSellableEntries.map(({ item, qty }) => {
                const totalBucks = qty * item.sellBucksPerUnit;
                const totalGold = (qty * item.sellGoldPerUnit).toFixed(2);
                const slug = item.key.replace(':', '_');
                return (
                  <div
                    key={item.key}
                    data-testid={`market-sell-row-${slug}`}
                    className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded border-2 border-[#b57a42] bg-[#fff4da] flex items-center justify-center text-base shrink-0">
                          {item.emoji}
                        </div>
                        <div>
                          <div className="pixel-font text-[11px] font-bold">
                            {item.name} ×{qty}
                          </div>
                          <div className="text-[11px] text-[#5e3414]">
                            Unit: {item.sellBucksPerUnit} B
                            {item.sellGoldPerUnit > 0
                              ? ` or ${item.sellGoldPerUnit.toFixed(2)} HG`
                              : ' (Bucks only)'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`market-sell-${slug}-bucks-1`}
                        disabled={busy || qty < 1 || !onSellItem}
                        onClick={() => onSellItem?.(item.key, 1, 'bucks')}
                        className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                      >
                        Sell 1 ({item.sellBucksPerUnit}B)
                      </button>
                      <button
                        type="button"
                        data-testid={`market-sell-${slug}-bucks-all`}
                        disabled={busy || qty < 1 || !onSellItem}
                        onClick={() => onSellItem?.(item.key, qty, 'bucks')}
                        className="zone-chip active pixel-font px-2 py-0.5 font-bold disabled:opacity-40"
                      >
                        Sell All ({totalBucks}B)
                      </button>
                      {item.sellGoldPerUnit > 0 && (
                        <>
                          <button
                            type="button"
                            data-testid={`market-sell-${slug}-gold-1`}
                            disabled={busy || qty < 1 || !onSellItem}
                            onClick={() => onSellItem?.(item.key, 1, 'gold')}
                            className="zone-chip pixel-font px-2 py-0.5 disabled:opacity-40"
                          >
                            🪙 1 ({item.sellGoldPerUnit.toFixed(2)}HG)
                          </button>
                          <button
                            type="button"
                            data-testid={`market-sell-${slug}-gold-all`}
                            disabled={busy || qty < 1 || !onSellItem}
                            onClick={() => onSellItem?.(item.key, qty, 'gold')}
                            className="zone-chip active pixel-font px-2 py-0.5 font-bold disabled:opacity-40"
                          >
                            🪙 All ({totalGold}HG)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              </>
            ))}
        </div>
      </div>
    </div>
  );
}
