import {
  CROP_CONFIGS,
  MAX_SEED_STACK_SIZE,
  buildSeedStacks,
  evaluatePlotState,
  getCropAverageMetrics,
  type CropId,
  type PlotSnapshot,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface PlotResourceModalProps {
  profile: ProfileSnapshot;
  plot: PlotSnapshot;
  busy: boolean;
  onClose: () => void;
  onPlant: (plotId: string, cropId: CropId) => void;
  onWater: (plotId: string) => void;
  onHarvest: (plotId: string) => void;
  onCompost: (plotId: string) => void;
  onOpenSeedShop: () => void;
}

function CropIcon({ cropId }: { cropId: CropId }) {
  switch (cropId) {
    case 'wheat':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="9" width="2" height="5" fill="#c9932c" />
          <rect x="5" y="5" width="6" height="5" fill="#f5cc47" />
          <rect x="6" y="3" width="4" height="3" fill="#ffe67d" />
        </svg>
      );
    case 'potato':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="4" y="6" width="8" height="6" fill="#c98e46" />
          <rect x="5" y="7" width="4" height="3" fill="#e6b065" />
          <rect x="9" y="9" width="1" height="1" fill="#825320" />
        </svg>
      );
    case 'tomato':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="3" width="2" height="2" fill="#46ab27" />
          <rect x="4" y="5" width="8" height="7" fill="#e62b22" />
          <rect x="5" y="6" width="2" height="2" fill="#ff8f87" />
        </svg>
      );
    case 'carrot':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="3" fill="#49b528" />
          <rect x="5" y="5" width="6" height="4" fill="#f27918" />
          <rect x="6" y="9" width="4" height="4" fill="#d9600d" />
          <rect x="7" y="13" width="2" height="1" fill="#b34905" />
        </svg>
      );
    case 'corn':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="3" width="4" height="8" fill="#ffd633" />
          <rect x="4" y="8" width="2" height="5" fill="#52b830" />
          <rect x="10" y="8" width="2" height="5" fill="#52b830" />
          <rect x="6" y="11" width="4" height="3" fill="#3c9120" />
        </svg>
      );
    case 'pumpkin':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="3" width="2" height="2" fill="#4a8021" />
          <rect x="3" y="5" width="10" height="8" fill="#ff771a" />
          <rect x="6" y="5" width="4" height="8" fill="#ff9842" />
        </svg>
      );
    case 'golden_berry':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="3" width="4" height="2" fill="#5ec746" />
          <rect x="4" y="5" width="8" height="7" fill="#ffd93b" />
          <rect x="5" y="6" width="3" height="3" fill="#fff8b0" />
        </svg>
      );
    case 'strawberry':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="3" fill="#46b531" />
          <rect x="4" y="5" width="8" height="6" fill="#e62b4d" />
          <rect x="6" y="11" width="4" height="2" fill="#c71d3c" />
        </svg>
      );
    case 'sugarcane':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="12" fill="#7be055" />
          <rect x="5" y="6" width="6" height="1" fill="#49992b" />
          <rect x="5" y="10" width="6" height="1" fill="#49992b" />
        </svg>
      );
    case 'cotton':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="10" width="2" height="4" fill="#6b4423" />
          <rect x="4" y="5" width="8" height="6" fill="#f5f7fa" />
          <rect x="5" y="4" width="6" height="2" fill="#ffffff" />
        </svg>
      );
    case 'sunflower':
      return (
        <svg className="w-7 h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="10" width="2" height="4" fill="#46ab27" />
          <rect x="4" y="3" width="8" height="8" fill="#ffd92b" />
          <rect x="6" y="5" width="4" height="4" fill="#6b3e1b" />
        </svg>
      );
  }
}

function formatGrowthTime(seconds: number): string {
  if (seconds >= 3600) {
    const h = seconds / 3600;
    return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
  }
  const m = Math.ceil(seconds / 60);
  return `${m}m`;
}

function formatCountdown(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return `${h}h ${m}m`;
  }
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

export function PlotResourceModal({
  profile,
  plot,
  busy,
  onClose,
  onPlant,
  onWater,
  onHarvest,
  onCompost,
  onOpenSeedShop,
}: PlotResourceModalProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const liveEval = evaluatePlotState(
    { cropId: plot.cropId, plantedAtMs: plot.plantedAtMs, wateredAtMs: plot.wateredAtMs },
    nowMs,
  );
  const stacks = buildSeedStacks(profile.inventory, MAX_SEED_STACK_SIZE);

  const [selectedStackIdx, setSelectedStackIdx] = useState(0);
  const activeStack = stacks[selectedStackIdx] ?? stacks[0] ?? null;
  const selectedCrop = activeStack ? CROP_CONFIGS[activeStack.cropId] : null;
  const selectedMetrics = activeStack ? getCropAverageMetrics(activeStack.cropId) : null;

  const activePlotCrop = plot.cropId ? CROP_CONFIGS[plot.cropId] : null;
  const activePlotMetrics = plot.cropId ? getCropAverageMetrics(plot.cropId) : null;

  return (
    <div
      data-testid="plot-resource-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[440px] max-h-[86%] flex flex-col p-3 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold">
              🌱 {plot.plotId.replace('_', ' ').toUpperCase()} ({plot.gridX}, {plot.gridZ})
            </div>
            <div className="text-[11px] text-[#5e3414]">
              Stage: <span className="font-semibold">{liveEval.stage.replace('_', ' ')}</span>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-plot-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        {liveEval.stage === 'empty' ? (
          <div className="wood-inner p-2.5 flex flex-col gap-2.5 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="pixel-font text-[10px] font-bold">
                SEED BAG (STACKS MAX {MAX_SEED_STACK_SIZE})
              </span>
              <button
                type="button"
                onClick={onOpenSeedShop}
                className="zone-chip pixel-font px-2 py-0.5 text-[9px]"
              >
                + Buy Seeds
              </button>
            </div>

            {stacks.length === 0 ? (
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-3 text-center text-xs text-[#5e3414] flex flex-col gap-2">
                <span>No seeds in your bag!</span>
                <button
                  type="button"
                  onClick={onOpenSeedShop}
                  className="zone-chip active pixel-font py-1.5 px-3 mx-auto font-bold"
                >
                  Open Seed Shop
                </button>
              </div>
            ) : (
              <>
                <div
                  data-testid="seed-stacks-grid"
                  className="grid grid-cols-4 sm:grid-cols-6 gap-1.5"
                >
                  {stacks.map((st, idx) => {
                    const isSelected = idx === (selectedStackIdx < stacks.length ? selectedStackIdx : 0);
                    return (
                      <button
                        key={`${st.cropId}-${st.stackIndex}`}
                        type="button"
                        data-testid={`seed-stack-${st.cropId}-${st.stackIndex}`}
                        onClick={() => setSelectedStackIdx(idx)}
                        className={`hotbar-slot w-full h-12 ${isSelected ? 'active' : ''}`}
                        title={`${CROP_CONFIGS[st.cropId].name} (${st.quantity}/${MAX_SEED_STACK_SIZE})`}
                      >
                        <CropIcon cropId={st.cropId} />
                        <span
                          data-testid={`seed-stack-qty-${st.cropId}-${st.stackIndex}`}
                          className="pixel-font absolute bottom-0.5 right-1 text-[9px] text-white drop-shadow-[0_1px_0_#2b1408]"
                        >
                          {st.quantity}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedCrop && selectedMetrics && activeStack && (
                  <div
                    data-testid="selected-seed-info"
                    className="bg-[#faebd0] border-2 border-[#a86c32] rounded p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CropIcon cropId={selectedCrop.id} />
                        <div>
                          <div className="pixel-font text-xs font-bold">
                            {selectedCrop.name} Seeds
                          </div>
                          <div className="text-[11px] text-[#5e3414]">
                            Stack {activeStack.quantity}/{MAX_SEED_STACK_SIZE} • Unlock Lv {selectedCrop.unlockLevel}
                          </div>
                        </div>
                      </div>
                      <span className="pixel-font text-[10px] text-[#2864b8] font-bold">
                        +{selectedCrop.xpPerHarvest} XP
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="bg-[#f3dcba] rounded px-2 py-1">
                        <span className="text-[#6b3a1b]">Water Need: </span>
                        <span className="font-bold text-[#2864b8]">{selectedCrop.waterCost.toFixed(1)} W</span>
                      </div>
                      <div className="bg-[#f3dcba] rounded px-2 py-1">
                        <span className="text-[#6b3a1b]">Growth Time: </span>
                        <span className="font-bold">{formatGrowthTime(selectedCrop.growthSeconds)}</span>
                      </div>
                      <div className="bg-[#f3dcba] rounded px-2 py-1">
                        <span className="text-[#6b3a1b]">Yield: </span>
                        <span className="font-bold">
                          {selectedCrop.minYield}–{selectedCrop.maxYield} (avg {selectedMetrics.avgYield})
                        </span>
                      </div>
                      <div className="bg-[#f3dcba] rounded px-2 py-1">
                        <span className="text-[#6b3a1b]">Avg Value: </span>
                        <span className="font-bold">
                          {selectedMetrics.avgBucks} B / {selectedMetrics.avgGold.toFixed(2)} HG
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="plot-plant-btn"
                      disabled={busy || profile.level < selectedCrop.unlockLevel}
                      onClick={() => onPlant(plot.plotId, selectedCrop.id)}
                      className="zone-chip active pixel-font py-2 font-bold disabled:opacity-40"
                    >
                      🌱 Plant {selectedCrop.name} (1 Seed)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="wood-inner p-3 flex flex-col gap-2.5">
            {activePlotCrop && activePlotMetrics && (
              <div className="bg-[#faebd0] border border-[#b57a42] rounded p-2.5 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <CropIcon cropId={activePlotCrop.id} />
                  <div>
                    <div className="pixel-font text-xs font-bold">{activePlotCrop.name}</div>
                    <div className="text-[11px] text-[#5e3414]">
                      Water Need: {activePlotCrop.waterCost.toFixed(1)} W • Avg Value: {activePlotMetrics.avgBucks} B / {activePlotMetrics.avgGold.toFixed(2)} HG
                    </div>
                  </div>
                </div>

                {liveEval.stage === 'planted_wet' && (
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px] font-medium">
                      <span>Growing...</span>
                      <span>{formatCountdown(liveEval.remainingSeconds)} left</span>
                    </div>
                    <div className="w-full h-2.5 bg-[#d9b88c] rounded overflow-hidden border border-[#8a5122]">
                      <div
                        className="h-full bg-[#58c435] transition-all duration-500"
                        style={{ width: `${Math.round(liveEval.progress * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {liveEval.stage === 'planted_dry' && (
                  <div className="text-[11px] text-[#8a3310]">
                    Needs {activePlotCrop.waterCost.toFixed(1)} W to start growing (withers in {formatCountdown(liveEval.remainingSeconds)}).
                  </div>
                )}

                {liveEval.stage === 'mature' && (
                  <div className="text-[11px] text-[#2c591a] font-semibold">
                    Ready to harvest! Yield: {activePlotCrop.minYield}–{activePlotCrop.maxYield} {activePlotCrop.name}.
                  </div>
                )}

                {liveEval.stage === 'withered' && (
                  <div className="text-[11px] text-[#7a1e16] font-semibold">
                    Crop withered past grace window. Clear into Compost (+2 Farm Bucks, +1 Wheat Seed, 0 HG).
                  </div>
                )}
              </div>
            )}

            {liveEval.stage === 'planted_dry' && (
              <button
                type="button"
                data-testid="plot-water-btn"
                disabled={busy || !activePlotCrop || profile.water < activePlotCrop.waterCost}
                onClick={() => onWater(plot.plotId)}
                className="zone-chip active pixel-font py-2 font-bold disabled:opacity-40"
              >
                💧 Water Crop (-{activePlotCrop?.waterCost.toFixed(1)} W)
              </button>
            )}

            {liveEval.stage === 'mature' && (
              <button
                type="button"
                data-testid="plot-harvest-btn"
                disabled={busy}
                onClick={() => onHarvest(plot.plotId)}
                className="zone-chip active pixel-font py-2 font-bold disabled:opacity-40"
              >
                🌾 Harvest Crop
              </button>
            )}

            {liveEval.stage === 'withered' && (
              <button
                type="button"
                data-testid="plot-compost-btn"
                disabled={busy}
                onClick={() => onCompost(plot.plotId)}
                className="zone-chip active pixel-font py-2 font-bold disabled:opacity-40"
              >
                ♻ Clear &amp; Compost (+2 B, +1 Wheat Seed)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
