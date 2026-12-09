import {
  BARN_REPAIR_CONFIG,
  CROP_CONFIGS,
  CROP_TO_SEED_RATIOS,
  DECOR_DEFS,
  DECOR_KINDS,
  FARM_ZONES,
  ITEM_DEFS,
  MAX_FARM_BEAUTY_XP_PCT,
  ORCHARD_MAX_TREES,
  ORCHARD_TREE_DEFS,
  SHED_UPGRADE_TIERS,
  SPRINKLER_CONFIG,
  evaluateOrchardTreeState,
  getDirtPlotCostBucks,
  getMaxSeedConversionBatches,
  type CropId,
  type DecorKind,
  type OrchardTreeKind,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';

export type FarmModalTab = 'shop' | 'shed' | 'barn' | 'orchard' | 'decor';

interface FarmModalProps {
  profile: ProfileSnapshot;
  activeTab: FarmModalTab;
  busy: boolean;
  onChangeTab: (tab: FarmModalTab) => void;
  onClose: () => void;
  onBuySeeds: (cropId: CropId, qty: number) => void;
  onSellCrop: (cropId: CropId, qty: number, currency: 'bucks' | 'gold') => void;
  onConvertCropToSeeds: (cropId: CropId, batches: number) => void;
  onUpgradeShed: () => void;
  onRepairBarn: () => void;
  onBuyPlot: () => void;
  onBuySprinkler: (initialWater: number) => void;
  onPlantOrchardTree?: (kind: OrchardTreeKind) => void;
  onWaterOrchardTree?: (treeId: string) => void;
  onHarvestOrchardTree?: (treeId: string) => void;
  onBuyDecor?: (kind: DecorKind) => void;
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
  onPlantOrchardTree,
  onWaterOrchardTree,
  onHarvestOrchardTree,
  onBuyDecor,
}: FarmModalProps) {
  const [sprinklerPrefill, setSprinklerPrefill] = useState('0');
  const [clockDeltaMs, setClockDeltaMs] = useState(0);
  useEffect(() => {
    setClockDeltaMs(0);
    const id = window.setInterval(() => setClockDeltaMs((d) => d + 1000), 1000);
    return () => window.clearInterval(id);
  }, [profile.serverTimeMs]);
  const effectiveNowMs = profile.serverTimeMs + clockDeltaMs;
  const orchardUnlocked = profile.unlockedZones.includes('west_orchard');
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

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
          <button
            type="button"
            data-testid="farm-tab-shop"
            onClick={() => onChangeTab('shop')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'shop' ? 'active' : ''}`}
          >
            🌱 Shop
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
          <button
            type="button"
            data-testid="farm-tab-orchard"
            onClick={() => onChangeTab('orchard')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'orchard' ? 'active' : ''}`}
          >
            🍎 Orchard ({profile.orchardTrees.length}/{ORCHARD_MAX_TREES})
          </button>
          <button
            type="button"
            data-testid="farm-tab-decor"
            onClick={() => onChangeTab('decor')}
            className={`zone-chip pixel-font py-1.5 font-bold ${activeTab === 'decor' ? 'active' : ''}`}
          >
            🌷 Decor (+{profile.farmBeauty.xpBonusPct}%)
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
          {activeTab === 'orchard' && (
            <div className="flex flex-col gap-2.5">
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5">
                <div className="pixel-font text-[10.5px] font-bold">
                  🍎 {FARM_ZONES.west_orchard.label} — {FARM_ZONES.west_orchard.specialty}
                </div>
                <div className="text-[11px] text-[#5e3414] mt-0.5">
                  Plant perennial Apple &amp; Cherry trees once — water them to bear harvestable fruit forever!
                </div>
                {!orchardUnlocked && (
                  <div className="mt-1.5 text-[11px] font-bold text-[#8c1d18]">
                    🔒 Locked: Click the West Orchard Terrace south of your yard to unlock (Lv{' '}
                    {FARM_ZONES.west_orchard.unlockLevel}, {FARM_ZONES.west_orchard.unlockBucks} B,{' '}
                    {FARM_ZONES.west_orchard.unlockWood} Wood).
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(['apple', 'cherry'] as OrchardTreeKind[]).map((kind) => {
                  const def = ORCHARD_TREE_DEFS[kind];
                  const canPlant =
                    orchardUnlocked &&
                    profile.level >= def.unlockLevel &&
                    profile.orchardTrees.length < ORCHARD_MAX_TREES &&
                    profile.farmBucks >= def.plantCostBucks &&
                    profile.wood >= def.plantCostWood;
                  return (
                    <div
                      key={kind}
                      className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="pixel-font text-[10.5px] font-bold">
                          {def.emoji} {def.name} (+{def.yieldQty}{' '}
                          {ITEM_DEFS[def.fruitItemKey]?.name ?? 'Fruit'})
                        </div>
                        <div className="text-[10.5px] text-[#5e3414] mt-0.5">
                          Lv {def.unlockLevel}+ • 💧 {def.waterCost.toFixed(1)} W •{' '}
                          {Math.round(def.growthSeconds / 3600)}h regrow • +{def.xpPerHarvest} XP
                        </div>
                        <div className="text-[10.5px] font-bold mt-1">
                          💵 {def.plantCostBucks} B • 🪵 {def.plantCostWood} Wood
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`plant-orchard-${kind}`}
                        disabled={busy || !canPlant}
                        onClick={() => onPlantOrchardTree?.(kind)}
                        className="zone-chip active pixel-font w-full py-1.5 text-[10px] font-bold disabled:opacity-40"
                      >
                        🌱 Plant {def.name}
                      </button>
                    </div>
                  );
                })}
              </div>

              {profile.orchardTrees.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="pixel-font text-[10px] font-bold text-[#5e3414]">
                    PLANTED ORCHARD TREES ({profile.orchardTrees.length}/{ORCHARD_MAX_TREES})
                  </div>
                  {profile.orchardTrees.map((tree) => {
                    const def = ORCHARD_TREE_DEFS[tree.kind];
                    const live = evaluateOrchardTreeState(tree.status, tree.readyAtMs, effectiveNowMs);
                    const minsLeft = Math.ceil(live.remainingSeconds / 60);
                    return (
                      <div
                        key={tree.id}
                        data-testid={`orchard-tree-card-${tree.id}`}
                        className={`rounded border p-2 flex items-center justify-between gap-2 ${
                          live.status === 'ready'
                            ? 'bg-[#e3f5d5] border-[#4b8a2e]'
                            : 'bg-[#faebd0] border-[#b57a42]'
                        }`}
                      >
                        <div>
                          <div className="pixel-font text-[10.5px] font-bold">
                            {def.emoji} {def.name} #{tree.slotIndex + 1}
                          </div>
                          <div className="text-[10.5px] text-[#5e3414]">
                            {live.status === 'dry'
                              ? `Needs ${def.waterCost.toFixed(1)} W to grow +${def.yieldQty} fruit`
                              : live.status === 'growing'
                                ? `Growing (~${minsLeft}m left)`
                                : `Ready to harvest (+${def.yieldQty} ${ITEM_DEFS[def.fruitItemKey]?.name})!`}
                          </div>
                        </div>
                        {live.status === 'dry' && (
                          <button
                            type="button"
                            data-testid={`water-orchard-${tree.id}`}
                            disabled={busy || profile.water < def.waterCost}
                            onClick={() => onWaterOrchardTree?.(tree.id)}
                            className="zone-chip active pixel-font px-2.5 py-1 text-[10px] font-bold disabled:opacity-40 shrink-0"
                          >
                            💧 Water
                          </button>
                        )}
                        {live.status === 'ready' && (
                          <button
                            type="button"
                            data-testid={`harvest-orchard-${tree.id}`}
                            disabled={busy}
                            onClick={() => onHarvestOrchardTree?.(tree.id)}
                            className="zone-chip active pixel-font px-2.5 py-1 text-[10px] font-bold shrink-0"
                          >
                            ✓ Harvest
                          </button>
                        )}
                        {live.status === 'growing' && (
                          <span className="pixel-font text-[9.5px] px-2 py-0.5 rounded bg-[#fde68a] text-[#78350f] font-bold shrink-0">
                            ⏳ {minsLeft}m
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'decor' && (
            <div className="flex flex-col gap-2">
              <div
                data-testid="farm-beauty-summary"
                className="rounded border-2 border-[#d99b1e] bg-[#fff8dc] p-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="pixel-font text-[10.5px] font-bold text-[#78350f]">
                    ✨ FARM BEAUTY SCORE: {profile.farmBeauty.beautyScore} (+{profile.farmBeauty.xpBonusPct}% / max +{MAX_FARM_BEAUTY_XP_PCT}% Harvest XP)
                  </div>
                  <div className="text-[11px] text-[#5e3414]">
                    Every 5 beauty points adds +1% Harvest XP. 🎃 Scarecrows active:{' '}
                    <b>{profile.farmBeauty.scarecrowCount}</b> (repels Crow Raids!).
                  </div>
                </div>
              </div>

              {DECOR_KINDS.map((kind) => {
                const def = DECOR_DEFS[kind];
                const stoneOwned = profile.inventory['mat:stone'] ?? 0;
                const unlocked = profile.level >= def.unlockLevel;
                const canAfford =
                  unlocked &&
                  profile.farmBucks >= def.costBucks &&
                  profile.wood >= def.costWood &&
                  stoneOwned >= def.costStone;
                return (
                  <div
                    key={kind}
                    className="rounded border border-[#b57a42] bg-[#faebd0] p-2 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="pixel-font text-[10.5px] font-bold">
                        {def.emoji} {def.name} (+{def.beautyPoints} Beauty)
                      </div>
                      <div className="text-[10.5px] text-[#5e3414]">
                        Lv {def.unlockLevel} • {def.costBucks} B
                        {def.costWood > 0 ? ` + ${def.costWood} Wood` : ''}
                        {def.costStone > 0 ? ` + ${def.costStone} Stone` : ''}
                        {def.nightGlow ? ' • Glows warm at night!' : ''}
                        {def.protectsCrops ? ' • Auto-repels Crow Raids!' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`buy-decor-${kind}`}
                      disabled={busy || !canAfford}
                      onClick={() => onBuyDecor?.(kind)}
                      className="zone-chip active pixel-font px-2.5 py-1 text-[10px] font-bold disabled:opacity-40 shrink-0"
                    >
                      {unlocked ? 'Buy & Place' : `Lv ${def.unlockLevel}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
