import {
  BARN_REPAIR_CONFIG,
  CROP_CONFIGS,
  CROP_TO_SEED_RATIOS,
  SHED_UPGRADE_TIERS,
  SPRINKLER_CONFIG,
  getDirtPlotCostBucks,
  getMaxSeedConversionBatches,
  type CropId,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { useState } from 'react';

interface FarmModalProps {
  profile: ProfileSnapshot;
  activeTab: 'shop' | 'shed' | 'barn';
  busy: boolean;
  onChangeTab: (tab: 'shop' | 'shed' | 'barn') => void;
  onClose: () => void;
  onBuySeeds: (cropId: CropId, qty: number) => void;
  onSellCrop: (cropId: CropId, qty: number, currency: 'bucks' | 'gold') => void;
  onConvertCropToSeeds: (cropId: CropId, batches: number) => void;
  onUpgradeShed: () => void;
  onRepairBarn: () => void;
  onBuyPlot: () => void;
  onBuySprinkler: (initialWater: number) => void;
}

export function FarmModal({
  profile,
  activeTab,
  busy,
  onChangeTab,
  onClose,
  onBuySeeds,
  onSellCrop,
  onConvertCropToSeeds,
  onUpgradeShed,
  onRepairBarn,
  onBuyPlot,
  onBuySprinkler,
}: FarmModalProps) {
  const [sprinklerPrefill, setSprinklerPrefill] = useState('0');
  const parsedPrefill = Math.max(0, Number(sprinklerPrefill) || 0);
  const crops = Object.values(CROP_CONFIGS);
  const nextPlotCost = getDirtPlotCostBucks(profile.plots.length);
  const nextShed = SHED_UPGRADE_TIERS.find((t) => t.tier === profile.shedTier + 1);
  const harvestedEntries = crops
    .map((c) => ({ crop: c, qty: profile.inventory[`crop:${c.id}`] ?? 0 }))
    .filter((x) => x.qty > 0);
  const seedEntries = crops
    .map((c) => ({ crop: c, qty: profile.inventory[`seed:${c.id}`] ?? 0 }))
    .filter((x) => x.qty > 0);

  return (
    <div
      data-testid="farm-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[520px] max-h-[88%] flex flex-col p-3 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div className="pixel-font text-xs sm:text-sm font-bold">
            FARM MANAGEMENT • LV {profile.level}
          </div>
          <button
            type="button"
            data-testid="close-farm-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="farm-tab-shop"
            onClick={() => onChangeTab('shop')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'shop' ? 'active' : ''}`}
          >
            🌱 Seed Shop
          </button>
          <button
            type="button"
            data-testid="farm-tab-shed"
            onClick={() => onChangeTab('shed')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'shed' ? 'active' : ''}`}
          >
            📦 Shed ({profile.shedUsed}/{profile.shedCapacity})
          </button>
          <button
            type="button"
            data-testid="farm-tab-barn"
            onClick={() => onChangeTab('barn')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'barn' ? 'active' : ''}`}
          >
            🏚 Barn {profile.barnRepaired ? '✓' : '🔒'}
          </button>
        </div>

        <div className="wood-inner p-2.5 overflow-y-auto flex-1 flex flex-col gap-2 text-xs">
          {activeTab === 'shop' && (
            <>
              <div className="flex items-center justify-between gap-2 bg-[#f2dfb8] border-2 border-[#a86c32] rounded p-2.5">
                <div>
                  <div className="pixel-font text-[10.5px] font-bold text-[#3d210f]">
                    🟫 New Dirt Plot (2×2)
                  </div>
                  <div className="text-[11px] text-[#5e3414]">
                    {nextPlotCost} B • Owned: {profile.plots.length} • Place in unlocked plot zone
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="shop-buy-plot-btn"
                  disabled={busy || profile.farmBucks < nextPlotCost}
                  onClick={onBuyPlot}
                  className="zone-chip active pixel-font px-2.5 py-1.5 font-bold disabled:opacity-40 shrink-0"
                >
                  Buy Plot ({nextPlotCost} B)
                </button>
              </div>
              <div className="flex flex-col gap-2 bg-[#e8f4fb] border-2 border-[#3b82b6] rounded p-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="pixel-font text-[10.5px] font-bold text-[#143d5e]">
                      💦 Water Sprinkler (1×1)
                    </div>
                    <div className="text-[11px] text-[#1f4e73]">
                      {SPRINKLER_CONFIG.costBucks} B • Owned: {profile.sprinklers.length} • Covers 8 squares around it
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="shop-buy-sprinkler-btn"
                    disabled={
                      busy ||
                      profile.farmBucks < SPRINKLER_CONFIG.costBucks ||
                      parsedPrefill > profile.water + 1e-9
                    }
                    onClick={() => onBuySprinkler(parsedPrefill)}
                    className="zone-chip active pixel-font px-2.5 py-1.5 font-bold disabled:opacity-40 shrink-0"
                  >
                    Buy ({SPRINKLER_CONFIG.costBucks} B)
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#1f4e73]">
                  <span>Pre-fill Water:</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    max={profile.water}
                    value={sprinklerPrefill}
                    onChange={(e) => setSprinklerPrefill(e.target.value)}
                    data-testid="shop-sprinkler-prefill-input"
                    className="w-20 bg-white border border-[#3b82b6] rounded px-1.5 py-0.5 text-xs font-bold text-[#143d5e]"
                  />
                  <span>W (Avail: {profile.water.toFixed(1)} W)</span>
                </div>
              </div>
              {crops.map((c) => {
              const owned = profile.inventory[`seed:${c.id}`] ?? 0;
              const unlocked = profile.level >= c.unlockLevel;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 bg-[#faebd0] border border-[#b57a42] rounded p-2"
                >
                  <div>
                    <div className="pixel-font text-[10.5px] font-bold">
                      {c.name} {unlocked ? '' : `(Unlocks Lv ${c.unlockLevel})`}
                    </div>
                    <div className="text-[11px] text-[#5e3414]">
                      {c.seedCostBucks} B • {c.waterCost} W • {Math.round(c.growthSeconds / 60)}m • Yield {c.minYield}–{c.maxYield} • Owned: {owned}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy || !unlocked || profile.farmBucks < c.seedCostBucks}
                      onClick={() => onBuySeeds(c.id, 1)}
                      className="zone-chip pixel-font px-2 py-1 disabled:opacity-40"
                    >
                      +1 ({c.seedCostBucks}B)
                    </button>
                    <button
                      type="button"
                      disabled={busy || !unlocked || profile.farmBucks < c.seedCostBucks * 5}
                      onClick={() => onBuySeeds(c.id, 5)}
                      className="zone-chip pixel-font px-2 py-1 disabled:opacity-40"
                    >
                      +5
                    </button>
                  </div>
                </div>
              );
            })}
            </>
          )}

          {activeTab === 'shed' && (
            <>
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="pixel-font text-[10.5px] font-bold">
                    Shed Tier {profile.shedTier} • {profile.shedUsed} / {profile.shedCapacity} Crop Slots
                  </div>
                  <div className="text-[11px] text-[#5e3414]">
                    Crops use Shed slots • Seeds are global (shared with Bag) • Woodpile:{' '}
                    {profile.wood}/{profile.woodpileCapacity} logs •{' '}
                    {nextShed
                      ? `Next Tier (${nextShed.capacity} slots): ${nextShed.costBucks} B + ${nextShed.costWood} Wood`
                      : 'Max Shed Tier Reached'}
                  </div>
                </div>
                {nextShed && (
                  <button
                    type="button"
                    data-testid="upgrade-shed-btn"
                    disabled={
                      busy ||
                      profile.farmBucks < nextShed.costBucks ||
                      profile.wood < nextShed.costWood
                    }
                    onClick={onUpgradeShed}
                    className="zone-chip pixel-font px-2.5 py-1.5 font-bold disabled:opacity-40"
                  >
                    Upgrade
                  </button>
                )}
              </div>

              <div className="pixel-font text-[10px] font-bold mt-1">
                SEEDS (GLOBAL — SHARED WITH BAG)
              </div>
              {seedEntries.length === 0 ? (
                <div className="text-[11px] text-[#6b3a1b] py-2 text-center">
                  No seeds in your global bag/shed. Visit the Seed Shop to stock up!
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {seedEntries.map(({ crop, qty }) => (
                    <div
                      key={crop.id}
                      className="bg-[#faebd0] border border-[#b57a42] rounded p-2 text-center"
                    >
                      <div className="pixel-font text-[10px] font-bold">
                        {crop.name} Seeds
                      </div>
                      <div className="text-xs font-bold text-[#5e3414] mt-0.5">×{qty}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pixel-font text-[10px] font-bold mt-1">
                HARVESTED CROPS IN SHED
              </div>
              {harvestedEntries.length === 0 ? (
                <div className="text-[11px] text-[#6b3a1b] py-3 text-center">
                  No harvested crops yet. Plant, water, and harvest plots!
                </div>
              ) : (
                harvestedEntries.map(({ crop, qty }) => {
                  const ratio = CROP_TO_SEED_RATIOS[crop.id];
                  const maxBatches = getMaxSeedConversionBatches(crop.id, qty);
                  return (
                    <div
                      key={crop.id}
                      className="flex flex-col gap-1.5 bg-[#faebd0] border border-[#b57a42] rounded p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="pixel-font text-[10.5px] font-bold">
                            {crop.name} ×{qty}
                          </div>
                          <div className="text-[11px] text-[#5e3414]">
                            Sell 1: {crop.sellBucksPerUnit} B or {crop.sellGoldPerUnit.toFixed(2)} HG • Seed Ratio: {ratio.cropsRequired} {crop.name} → {ratio.seedsProduced} Seed{ratio.seedsProduced > 1 ? 's' : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onSellCrop(crop.id, qty, 'bucks')}
                            className="zone-chip pixel-font px-2 py-1"
                          >
                            Sell All ({qty * crop.sellBucksPerUnit}B)
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onSellCrop(crop.id, qty, 'gold')}
                            className="zone-chip pixel-font px-2 py-1"
                          >
                            Sell All ({(qty * crop.sellGoldPerUnit).toFixed(2)}HG)
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded bg-[#e8f5df] border border-[#6ca64e] px-2 py-1">
                        <span className="text-[10.5px] font-semibold text-[#285415]">
                          🌱 Convert to Seeds ({ratio.cropsRequired}→{ratio.seedsProduced})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`shed-convert-${crop.id}-1`}
                            disabled={busy || maxBatches < 1}
                            onClick={() => onConvertCropToSeeds(crop.id, 1)}
                            className="zone-chip pixel-font px-2 py-0.5 bg-[#d9f2cc] border-[#4b8a2e] text-[#285415] font-bold disabled:opacity-40"
                          >
                            🌱 {ratio.cropsRequired}→{ratio.seedsProduced} Seed
                          </button>
                          {maxBatches > 1 && (
                            <button
                              type="button"
                              data-testid={`shed-convert-${crop.id}-max`}
                              disabled={busy}
                              onClick={() => onConvertCropToSeeds(crop.id, maxBatches)}
                              className="zone-chip pixel-font px-2 py-0.5 bg-[#4b8a2e] border-[#285415] text-white font-bold disabled:opacity-40"
                            >
                              🌱 All ({maxBatches * ratio.cropsRequired}→{maxBatches * ratio.seedsProduced})
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'barn' && (
            <div className="bg-[#faebd0] border border-[#b57a42] rounded p-3 flex flex-col gap-2.5">
              <div className="pixel-font text-xs font-bold">
                {profile.barnRepaired ? '✅ Red Barn Repaired!' : '🏚 Broken Barn'}
              </div>
              <div className="text-xs text-[#5e3414] leading-relaxed">
                {profile.barnRepaired
                  ? `Your Barn is fully restored (+${BARN_REPAIR_CONFIG.shedBonusCapacity} Shed capacity bonus). Animal Pens and Feed Mill unlock in M3!`
                  : `Repairing the Barn restores the landmark roof, adds +${BARN_REPAIR_CONFIG.shedBonusCapacity} Shed capacity, and unlocks Animal Husbandry (M3).`}
              </div>
              {!profile.barnRepaired && (
                <>
                  <div className="pixel-font text-[10px] text-[#4a2610] flex flex-wrap gap-3">
                    <span>Level: {profile.level}/{BARN_REPAIR_CONFIG.unlockLevel}</span>
                    <span>Bucks: {profile.farmBucks}/{BARN_REPAIR_CONFIG.costBucks}</span>
                    <span>Wood: {profile.wood}/{BARN_REPAIR_CONFIG.costWood}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="repair-barn-btn"
                    disabled={
                      busy ||
                      profile.level < BARN_REPAIR_CONFIG.unlockLevel ||
                      profile.farmBucks < BARN_REPAIR_CONFIG.costBucks ||
                      profile.wood < BARN_REPAIR_CONFIG.costWood
                    }
                    onClick={onRepairBarn}
                    className="zone-chip active pixel-font py-2 font-bold disabled:opacity-40"
                  >
                    🔨 Repair Barn ({BARN_REPAIR_CONFIG.costBucks} B + {BARN_REPAIR_CONFIG.costWood} Wood)
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
