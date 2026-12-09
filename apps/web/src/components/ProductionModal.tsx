import {
  BUILDING_DEFS,
  ITEM_DEFS,
  QUARRY_CONFIG,
  RECIPE_DEFS,
  TOOL_UPGRADE_TIERS,
  evaluateQuarryStatus,
  type BuildingKind,
  type ProfileSnapshot,
  type ToolKind,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';

export type ProductionHubTab = 'stations' | 'quarry' | 'forge';

interface ProductionModalProps {
  profile: ProfileSnapshot;
  activeTab: ProductionHubTab;
  busy: boolean;
  onChangeTab: (tab: ProductionHubTab) => void;
  onClose: () => void;
  onBuildBuilding: (kind: BuildingKind) => void;
  onUpgradeSlots: (kind: BuildingKind) => void;
  onStartJob: (kind: BuildingKind, recipeId: string) => void;
  onCollectJob: (jobId: string) => void;
  onMineQuarry: () => void;
  onUpgradeTool: (toolKind: ToolKind) => void;
  onOpenBarnTab: () => void;
}

const BUILDING_ORDER: BuildingKind[] = [
  'sawmill',
  'feed_mill',
  'bakery',
  'preserves_kitchen',
  'loom',
  'dairy',
];

const TOOL_METADATA: Array<{
  kind: ToolKind;
  name: string;
  emoji: string;
  effectByTier: Record<number, string>;
}> = [
  {
    kind: 'hoe',
    name: 'Harvest Hoe',
    emoji: '🌾',
    effectByTier: {
      1: '6% base Golden Harvest chance',
      2: '+2% Golden Harvest chance (8% total)',
      3: '+4% Golden Harvest chance (10% total)',
    },
  },
  {
    kind: 'can',
    name: 'Watering Can',
    emoji: '🚿',
    effectByTier: {
      1: 'Base Rain Barrel output',
      2: '+15% extra free Rain Barrel water',
      3: '+30% extra free Rain Barrel water',
    },
  },
  {
    kind: 'axe',
    name: 'Forest Axe',
    emoji: '🪓',
    effectByTier: {
      1: 'Base 2–4 Wood per tree chop',
      2: '+1 extra Wood per tree chop (3–5)',
      3: '+2 extra Wood per tree chop (4–6)',
    },
  },
];

function getItemLabel(itemKey: string): { name: string; emoji: string } {
  if (itemKey === 'wood') return { name: 'Wood', emoji: '🪵' };
  const def = ITEM_DEFS[itemKey];
  if (def) return { name: def.name, emoji: def.emoji };
  return { name: itemKey, emoji: '📦' };
}

function getOwnedQty(profile: ProfileSnapshot, itemKey: string): number {
  if (itemKey === 'wood') return Math.max(0, Math.floor(profile.wood));
  return Math.max(0, Math.floor(profile.inventory[itemKey] ?? 0));
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

export function ProductionModal({
  profile,
  activeTab,
  busy,
  onChangeTab,
  onClose,
  onBuildBuilding,
  onUpgradeSlots,
  onStartJob,
  onCollectJob,
  onMineQuarry,
  onUpgradeTool,
  onOpenBarnTab,
}: ProductionModalProps) {
  const [selectedKind, setSelectedKind] = useState<BuildingKind>('sawmill');
  const [clockDeltaMs, setClockDeltaMs] = useState(0);

  useEffect(() => {
    setClockDeltaMs(0);
    const id = window.setInterval(() => setClockDeltaMs((d) => d + 1000), 1000);
    return () => window.clearInterval(id);
  }, [profile.serverTimeMs]);

  const effectiveNowMs = profile.serverTimeMs + clockDeltaMs;
  const quarryStatus = evaluateQuarryStatus(
    profile.level,
    profile.quarry.lastMinedAtMs,
    effectiveNowMs,
  );

  const selectedDef = BUILDING_DEFS[selectedKind];
  const selectedSnap = profile.buildings.find((b) => b.kind === selectedKind) ?? {
    kind: selectedKind,
    built: false,
    queueSlots: selectedDef.baseQueueSlots,
    jobs: [],
  };
  const stationRecipes = RECIPE_DEFS.filter((r) => r.buildingKind === selectedKind);

  const stoneQty = getOwnedQty(profile, 'mat:stone');
  const plankQty = getOwnedQty(profile, 'mat:plank');
  const ironQty = getOwnedQty(profile, 'mat:iron_ore');
  const goldOreQty = getOwnedQty(profile, 'mat:gold_ore');

  return (
    <div
      data-testid="production-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-3"
    >
      <div className="wood-panel w-full max-w-[760px] max-h-[92%] flex flex-col p-3.5 gap-2.5 text-[#3d210f]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <span>🏭</span>
              <span>HOMESTEAD WORKSHOP, QUARRY &amp; FORGE</span>
            </div>
            <div className="text-[11px] text-[#5e3414] mt-0.5 flex flex-wrap gap-2">
              <span>🪨 Stone: {stoneQty}</span>
              <span>🪵 Planks: {plankQty}</span>
              <span>⛓️ Iron: {ironQty}</span>
              <span>🪨✨ Gold Ore: {goldOreQty}</span>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-production-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2.5 py-1 font-bold shrink-0"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Top Tabs */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="tab-stations"
            onClick={() => onChangeTab('stations')}
            className={`zone-chip pixel-font px-2.5 py-1 font-bold ${
              activeTab === 'stations' ? 'active' : ''
            }`}
          >
            🏭 Stations
          </button>
          <button
            type="button"
            data-testid="tab-quarry"
            onClick={() => onChangeTab('quarry')}
            className={`zone-chip pixel-font px-2.5 py-1 font-bold ${
              activeTab === 'quarry' ? 'active' : ''
            }`}
          >
            ⛏️ Quarry {quarryStatus.canMine ? '!' : ''}
          </button>
          <button
            type="button"
            data-testid="tab-forge"
            onClick={() => onChangeTab('forge')}
            className={`zone-chip pixel-font px-2.5 py-1 font-bold ${
              activeTab === 'forge' ? 'active' : ''
            }`}
          >
            🔨 Forge Tools
          </button>
        </div>

        {/* Stations Tab */}
        {activeTab === 'stations' && (
          <div className="wood-inner p-2.5 overflow-y-auto flex-1 flex flex-col gap-2.5 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {BUILDING_ORDER.map((kind) => {
                const def = BUILDING_DEFS[kind];
                const snap = profile.buildings.find((b) => b.kind === kind);
                const readyCount = (snap?.jobs ?? []).filter(
                  (j) => effectiveNowMs >= j.completesAtMs,
                ).length;
                return (
                  <button
                    key={kind}
                    type="button"
                    data-testid={`select-station-${kind}`}
                    onClick={() => setSelectedKind(kind)}
                    className={`zone-chip pixel-font px-2 py-1 text-[10px] font-bold ${
                      selectedKind === kind ? 'active' : ''
                    } ${!snap?.built ? 'opacity-80' : ''}`}
                  >
                    {def.emoji} {def.name}
                    {readyCount > 0 ? ` (${readyCount}✓)` : !snap?.built ? ` Lv${def.unlockLevel}` : ''}
                  </button>
                );
              })}
            </div>

            {!selectedSnap.built ? (
              <div className="bg-[#faebd0] border-2 border-[#b57a42] rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="pixel-font text-xs font-bold flex items-center gap-1.5">
                    <span>{selectedDef.emoji}</span>
                    <span>Build {selectedDef.name}</span>
                  </div>
                  <div className="text-[11px] text-[#5e3414] mt-1">
                    Requires Farm Level {selectedDef.unlockLevel}
                    {selectedDef.requiresBarnRepaired ? ' + Repaired Red Barn' : ''} • Starts with{' '}
                    {selectedDef.baseQueueSlots} queue slots.
                  </div>
                  <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-bold">
                    <span className={profile.farmBucks >= selectedDef.buildCostBucks ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                      💵 {selectedDef.buildCostBucks} B
                    </span>
                    <span className={profile.wood >= selectedDef.buildCostWood ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                      🪵 {selectedDef.buildCostWood} Wood
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  {selectedDef.requiresBarnRepaired && !profile.barnRepaired ? (
                    <button
                      type="button"
                      onClick={onOpenBarnTab}
                      className="zone-chip pixel-font px-3 py-1.5 font-bold bg-[#fde68a]"
                    >
                      🏚 Repair Barn First
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`build-building-${selectedKind}`}
                      disabled={
                        busy ||
                        profile.level < selectedDef.unlockLevel ||
                        profile.farmBucks < selectedDef.buildCostBucks ||
                        profile.wood < selectedDef.buildCostWood
                      }
                      onClick={() => onBuildBuilding(selectedKind)}
                      className="zone-chip active pixel-font px-3 py-1.5 font-bold disabled:opacity-40"
                    >
                      🏗 Build Station
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Queue Banner & Slot Upgrade */}
                <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="pixel-font text-[10.5px] font-bold">
                      {selectedDef.emoji} {selectedDef.name} Queue ({selectedSnap.jobs.length}/
                      {selectedSnap.queueSlots})
                    </div>
                    <div className="text-[11px] text-[#5e3414]">
                      Add recipes to queue sequentially or upgrade slots to craft while away.
                    </div>
                  </div>
                  {selectedSnap.queueSlots < selectedDef.maxQueueSlots && (
                    <button
                      type="button"
                      data-testid={`upgrade-slots-${selectedKind}`}
                      disabled={
                        busy ||
                        profile.farmBucks <
                          (selectedDef.slotUpgradeCostBucks[selectedSnap.queueSlots] ?? 99999)
                      }
                      onClick={() => onUpgradeSlots(selectedKind)}
                      className="zone-chip pixel-font px-2.5 py-1 text-[10px] font-bold disabled:opacity-40"
                    >
                      +1 Slot ({selectedDef.slotUpgradeCostBucks[selectedSnap.queueSlots] ?? 0} B)
                    </button>
                  )}
                </div>

                {/* Active/Ready Jobs */}
                {selectedSnap.jobs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedSnap.jobs.map((job) => {
                      const remaining = Math.max(0, Math.ceil((job.completesAtMs - effectiveNowMs) / 1000));
                      const isReady = remaining === 0;
                      const outMeta = getItemLabel(job.outputItemKey);
                      return (
                        <div
                          key={job.id}
                          data-testid={`production-job-${job.id}`}
                          className={`rounded border p-2 flex items-center justify-between gap-2 ${
                            isReady
                              ? 'bg-[#e3f5d5] border-[#4b8a2e]'
                              : 'bg-[#fff8dc] border-[#d99b1e]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="pixel-font text-[10px] font-bold truncate">
                              {outMeta.emoji} {job.outputQty}× {outMeta.name}
                            </div>
                            <div className="text-[10.5px] text-[#5e3414]">
                              {isReady ? 'Ready to collect!' : `Crafting: ${formatDuration(remaining)}`}
                            </div>
                          </div>
                          {isReady ? (
                            <button
                              type="button"
                              data-testid={`collect-job-${job.id}`}
                              disabled={busy}
                              onClick={() => onCollectJob(job.id)}
                              className="zone-chip active pixel-font px-2.5 py-1 text-[10px] font-bold shrink-0"
                            >
                              ✓ Collect
                            </button>
                          ) : (
                            <span className="pixel-font text-[9.5px] px-2 py-0.5 rounded bg-[#fde68a] text-[#78350f] font-bold shrink-0">
                              ⏳ {formatDuration(remaining)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Recipe List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stationRecipes.map((rec) => {
                    const out = getItemLabel(rec.outputItemKey);
                    const unlocked = profile.level >= rec.unlockLevel;
                    const hasInputs = rec.inputs.every(
                      (inp) => getOwnedQty(profile, inp.itemKey) >= inp.quantity,
                    );
                    const queueOpen = selectedSnap.jobs.length < selectedSnap.queueSlots;
                    return (
                      <div
                        key={rec.id}
                        data-testid={`recipe-card-${rec.id}`}
                        className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="pixel-font text-[10.5px] font-bold">
                              {out.emoji} {rec.outputQty}× {out.name}
                            </span>
                            <span className="text-[10px] text-[#5e3414]">
                              ⏱ {formatDuration(rec.craftSeconds)} • ✨ +{rec.xpReward} XP
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {rec.inputs.map((inp) => {
                              const meta = getItemLabel(inp.itemKey);
                              const owned = getOwnedQty(profile, inp.itemKey);
                              const enough = owned >= inp.quantity;
                              return (
                                <span
                                  key={inp.itemKey}
                                  className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                    enough
                                      ? 'bg-[#e3f5d5] border-[#4b8a2e] text-[#286e18]'
                                      : 'bg-[#fee2e2] border-[#b91c1c] text-[#991b1b]'
                                  }`}
                                >
                                  {meta.emoji} {meta.name}: {owned}/{inp.quantity}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`craft-recipe-${rec.id}`}
                          disabled={busy || !unlocked || !hasInputs || !queueOpen}
                          onClick={() => onStartJob(selectedKind, rec.id)}
                          className="zone-chip active pixel-font w-full py-1 text-[10px] font-bold disabled:opacity-40"
                        >
                          {!unlocked
                            ? `🔒 Unlocks Lv ${rec.unlockLevel}`
                            : !queueOpen
                              ? 'Queue Full'
                              : !hasInputs
                                ? 'Missing Ingredients'
                                : `⚙ Craft (${rec.outputQty}×)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* Quarry Tab */}
        {activeTab === 'quarry' && (
          <div className="wood-inner p-3 overflow-y-auto flex-1 flex flex-col gap-3 text-xs">
            <div className="bg-[#faebd0] border-2 border-[#b57a42] rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="pixel-font text-xs font-bold flex items-center gap-1.5">
                  <span>⛏️</span>
                  <span>NORTH CLIFF QUARRY MINE</span>
                </div>
                <div className="text-[11px] text-[#5e3414] mt-1 leading-relaxed">
                  Extract <strong>{QUARRY_CONFIG.stoneMin}–{QUARRY_CONFIG.stoneMax} Stone</strong>{' '}
                  per run (+{QUARRY_CONFIG.xpPerMine} XP, 3m cooldown).{' '}
                  {quarryStatus.ironUnlocked
                    ? '⛓️ Iron Ore veins active! '
                    : `Iron Ore unlocks at Lv ${QUARRY_CONFIG.ironUnlockLevel}. `}
                  {quarryStatus.goldUnlocked
                    ? '✨ Gold Ore bonus veins active!'
                    : `Gold Ore bonus unlocks at Lv ${QUARRY_CONFIG.goldUnlockLevel}.`}
                </div>
              </div>
              <button
                type="button"
                data-testid="mine-quarry-btn"
                disabled={busy || !quarryStatus.canMine}
                onClick={onMineQuarry}
                className="zone-chip active pixel-font px-4 py-2 font-bold shrink-0 disabled:opacity-40"
              >
                {!quarryStatus.unlocked
                  ? `🔒 Unlocks Lv ${QUARRY_CONFIG.unlockLevel}`
                  : quarryStatus.cooldownRemainingSeconds > 0
                    ? `⏳ ${formatDuration(quarryStatus.cooldownRemainingSeconds)}`
                    : '⛏️ Mine Quarry'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5">
                <div className="pixel-font text-[10px] font-bold">🪨 STONE</div>
                <div className="text-lg font-bold mt-0.5">{stoneQty}</div>
                <div className="text-[10.5px] text-[#5e3414]">Builds pens &amp; Iron/Gold tools</div>
              </div>
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5">
                <div className="pixel-font text-[10px] font-bold">⛓️ IRON ORE</div>
                <div className="text-lg font-bold mt-0.5">{ironQty}</div>
                <div className="text-[10.5px] text-[#5e3414]">
                  {quarryStatus.ironUnlocked ? '1–2 per mine • Forges Tier 3 Gold Tools' : 'Unlocks Lv 4'}
                </div>
              </div>
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5">
                <div className="pixel-font text-[10px] font-bold">🪨✨ GOLD ORE</div>
                <div className="text-lg font-bold mt-0.5">{goldOreQty}</div>
                <div className="text-[10.5px] text-[#5e3414]">
                  {quarryStatus.goldUnlocked ? 'High-value Bucks ore (Lv 7+)' : 'Unlocks Lv 7'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Forge Tools Tab */}
        {activeTab === 'forge' && (
          <div className="wood-inner p-3 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {TOOL_METADATA.map((tool) => {
              const currentTier =
                tool.kind === 'hoe'
                  ? profile.tools.hoeTier
                  : tool.kind === 'can'
                    ? profile.tools.canTier
                    : profile.tools.axeTier;
              const currentCfg = TOOL_UPGRADE_TIERS.find((t) => t.tier === currentTier) ?? TOOL_UPGRADE_TIERS[0];
              const nextCfg = TOOL_UPGRADE_TIERS.find((t) => t.tier === currentTier + 1) ?? null;

              const canAfford =
                nextCfg !== null &&
                profile.farmBucks >= nextCfg.costBucks &&
                plankQty >= nextCfg.costPlanks &&
                stoneQty >= nextCfg.costStone &&
                ironQty >= nextCfg.costIronOre;

              return (
                <div
                  key={tool.kind}
                  data-testid={`tool-card-${tool.kind}`}
                  className="bg-[#faebd0] border-2 border-[#b57a42] rounded p-2.5 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="pixel-font text-xs font-bold flex items-center gap-1.5">
                      <span className="text-base">{tool.emoji}</span>
                      <span>{tool.name}</span>
                    </div>
                    <div className="mt-1 inline-block pixel-font text-[9px] px-1.5 py-0.5 rounded bg-[#fde68a] border border-[#b45309] text-[#78350f] font-bold">
                      TIER {currentTier} • {currentCfg.name.toUpperCase()}
                    </div>
                    <div className="text-[11px] text-[#286e18] font-semibold mt-1.5">
                      {tool.effectByTier[currentTier]}
                    </div>

                    {nextCfg ? (
                      <div className="mt-2 pt-2 border-t border-[#d8b483] text-[10.5px]">
                        <div className="font-bold text-[#4a2610]">
                          Next: Tier {nextCfg.tier} {nextCfg.name}
                        </div>
                        <div className="text-[#5e3414] mt-0.5">{tool.effectByTier[nextCfg.tier]}</div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5 font-bold">
                          <span className={profile.farmBucks >= nextCfg.costBucks ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                            💵 {nextCfg.costBucks} B
                          </span>
                          <span className={plankQty >= nextCfg.costPlanks ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                            🪵 {nextCfg.costPlanks} Planks
                          </span>
                          <span className={stoneQty >= nextCfg.costStone ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                            🪨 {nextCfg.costStone} Stone
                          </span>
                          {nextCfg.costIronOre > 0 && (
                            <span className={ironQty >= nextCfg.costIronOre ? 'text-[#286e18]' : 'text-[#8c1d18]'}>
                              ⛓️ {nextCfg.costIronOre} Iron
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-[11px] font-bold text-[#286e18]">
                        ★ Masterwork Max Tier
                      </div>
                    )}
                  </div>

                  {nextCfg && (
                    <button
                      type="button"
                      data-testid={`upgrade-tool-${tool.kind}`}
                      disabled={busy || !canAfford}
                      onClick={() => onUpgradeTool(tool.kind)}
                      className="zone-chip active pixel-font w-full py-1.5 text-[10px] font-bold disabled:opacity-40"
                    >
                      🔨 Forge {nextCfg.name}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
