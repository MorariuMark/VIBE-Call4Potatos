import {
  CROP_CONFIGS,
  FARM_SIGN_MAX_LENGTH,
  MAX_GOLD_PER_WATER,
  getCropAverageMetrics,
  type ClaimSeasonalTierResponse,
  type CrateRarity,
  type CropId,
  type HarvestWheelSpinMode,
  type OpenCrateResponse,
  type ProfileSnapshot,
  type QuestProgressSnapshot,
  type SpinWheelResponse,
  type StartAdResponse,
  type UpdateCosmeticsRequest,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';
import { StubAdOverlay } from './StubAdOverlay';

interface HomesteadHubModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onClaimDailyStreak: () => void;
  onClaimQuest: (quest: QuestProgressSnapshot) => void;
  onStartWheelAd: () => Promise<StartAdResponse | null>;
  onSpinWheel: (mode: HarvestWheelSpinMode, adToken?: string) => Promise<SpinWheelResponse | null>;
  onOpenMysteryCrate: () => Promise<OpenCrateResponse | null>;
  onUpdateCosmetics: (body: UpdateCosmeticsRequest) => Promise<void>;
  onClaimSeasonalTier: (tierIndex: number) => Promise<ClaimSeasonalTierResponse | null>;
}

type HubTab =
  | 'daily'
  | 'wheel'
  | 'crates'
  | 'wardrobe'
  | 'season'
  | 'achievements'
  | 'almanac'
  | 'stats';

const RARITY_BADGE: Record<CrateRarity, string> = {
  common: 'bg-[#e7e5e4] text-[#44403c] border-[#a8a29e]',
  uncommon: 'bg-[#dcfce7] text-[#166534] border-[#4ade80]',
  rare: 'bg-[#dbeafe] text-[#1d4ed8] border-[#60a5fa]',
  epic: 'bg-[#fae8ff] text-[#86198f] border-[#e879f9]',
};
type AchFilter = 'all' | 'ready' | 'claimed';

function formatGrowthTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function HomesteadHubModal({
  profile,
  busy,
  onClose,
  onClaimDailyStreak,
  onClaimQuest,
  onStartWheelAd,
  onSpinWheel,
  onOpenMysteryCrate,
  onUpdateCosmetics,
  onClaimSeasonalTier,
}: HomesteadHubModalProps) {
  const [tab, setTab] = useState<HubTab>('daily');
  const [achFilter, setAchFilter] = useState<AchFilter>('all');
  const [wheelAngleDeg, setWheelAngleDeg] = useState(0);
  const [wheelRewardText, setWheelRewardText] = useState<string | null>(null);
  const [pendingWheelAd, setPendingWheelAd] = useState<StartAdResponse | null>(null);
  const [crateDropText, setCrateDropText] = useState<string | null>(null);
  const [farmSignDraft, setFarmSignDraft] = useState(profile.cosmetics.farmSignText);

  useEffect(() => {
    setFarmSignDraft(profile.cosmetics.farmSignText);
  }, [profile.cosmetics.farmSignText]);

  const { dailyStreak, daily, achievements, stats, unlockedCosmetics } = profile.quests;
  const readyDailyCount = daily.filter((q) => q.completed && !q.claimed).length;
  const readyAchCount = achievements.filter((q) => q.completed && !q.claimed).length;
  const claimedAchCount = achievements.filter((q) => q.claimed).length;

  const filteredAchievements = achievements.filter((a) => {
    if (achFilter === 'ready') return a.completed && !a.claimed;
    if (achFilter === 'claimed') return a.claimed;
    return true;
  });

  const crops = Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>;

  const { harvestWheel } = profile;
  const wheelGradientStops = (() => {
    let acc = 0;
    return harvestWheel.segments
      .map((seg) => {
        const start = acc;
        acc += seg.weight;
        return `${seg.colorHex} ${start}% ${acc}%`;
      })
      .join(', ');
  })();

  const handleSpinResult = (res: SpinWheelResponse | null) => {
    if (!res) return;
    let acc = 0;
    let midWeight = 50;
    for (const seg of harvestWheel.segments) {
      if (seg.id === res.segment.id) {
        midWeight = acc + seg.weight / 2;
        break;
      }
      acc += seg.weight;
    }
    const targetDeg = 360 - (midWeight / 100) * 360;
    setWheelAngleDeg((prev) => prev + 720 + ((targetDeg - (prev % 360) + 360) % 360));
    setWheelRewardText(`Won ${res.rewardLabel}!`);
  };

  return (
    <div
      data-testid="homestead-hub-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Homestead Hub & Almanac"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="wood-panel w-full max-w-[660px] max-h-[82vh] flex flex-col p-3 sm:p-4 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#4a2610]">
              🏠 HOMESTEAD HUB &amp; ALMANAC
            </div>
            <div className="text-[11px] text-[#6b3a1b]">
              Daily Login Streak, Tasks, 30 Achievements &amp; Valley Crop Guide
            </div>
          </div>
          <button
            type="button"
            data-testid="close-homestead-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 text-[10px]"
          >
            ✕ Close
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="homestead-tab-daily"
            onClick={() => setTab('daily')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'daily' ? 'active' : ''
            }`}
          >
            🎁 Daily ({readyDailyCount + (dailyStreak.canClaimToday ? 1 : 0)})
          </button>
          <button
            type="button"
            data-testid="homestead-tab-wheel"
            onClick={() => setTab('wheel')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'wheel' ? 'active' : ''
            }`}
          >
            🎡 Wheel {harvestWheel.freeReady ? '●' : ''}
          </button>
          <button
            type="button"
            data-testid="homestead-tab-crates"
            onClick={() => setTab('crates')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'crates' ? 'active' : ''
            }`}
          >
            📦 Crates
          </button>
          <button
            type="button"
            data-testid="homestead-tab-wardrobe"
            onClick={() => setTab('wardrobe')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'wardrobe' ? 'active' : ''
            }`}
          >
            🧢 Wardrobe
          </button>
          <button
            type="button"
            data-testid="homestead-tab-season"
            onClick={() => setTab('season')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'season' ? 'active' : ''
            }`}
          >
            🎪 Season ({profile.seasonalEvent.points}★)
          </button>
          <button
            type="button"
            data-testid="homestead-tab-achievements"
            onClick={() => setTab('achievements')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'achievements' ? 'active' : ''
            }`}
          >
            🏆 Badges ({claimedAchCount}/{achievements.length}
            {readyAchCount > 0 ? ` • ${readyAchCount}!` : ''})
          </button>
          <button
            type="button"
            data-testid="homestead-tab-almanac"
            onClick={() => setTab('almanac')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'almanac' ? 'active' : ''
            }`}
          >
            📖 Almanac
          </button>
          <button
            type="button"
            data-testid="homestead-tab-stats"
            onClick={() => setTab('stats')}
            className={`zone-chip pixel-font py-1.5 px-2 text-[9.5px] font-bold ${
              tab === 'stats' ? 'active' : ''
            }`}
          >
            📊 Stats
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-2.5">
          {tab === 'daily' && (
            <>
              <div className="wood-inner p-2.5 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="pixel-font text-[10.5px] font-bold text-[#4a2610]">
                      📅 7-DAY LOGIN STREAK (DAY {dailyStreak.currentStreak}/7 • UTC {dailyStreak.utcToday})
                    </div>
                    <div className="text-[11px] text-[#6b3a1b]">
                      Claim daily without breaking streak for Day 7 cosmetic unlock!
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="claim-daily-streak-btn"
                    disabled={busy || !dailyStreak.canClaimToday}
                    onClick={onClaimDailyStreak}
                    className="pixel-font px-3 py-1.5 rounded border-2 border-[#1c4f13] bg-[#2f7d22] hover:bg-[#379428] disabled:opacity-50 text-[10px] font-bold text-[#f4ffe8] shadow cursor-pointer disabled:cursor-not-allowed"
                  >
                    {dailyStreak.canClaimToday
                      ? `🎁 Claim Day ${dailyStreak.nextDayNumber}`
                      : '✓ Claimed Today'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5">
                  {dailyStreak.rewards.map((r) => {
                    const claimed = r.day <= dailyStreak.currentStreak;
                    const isNext = dailyStreak.canClaimToday && r.day === dailyStreak.nextDayNumber;
                    return (
                      <div
                        key={r.day}
                        className={`rounded border p-1.5 text-center text-[10px] ${
                          claimed
                            ? 'bg-[#e3f7dc] border-[#2f7d22] text-[#1f5616]'
                            : isNext
                              ? 'bg-[#fff3c4] border-[#d97706] text-[#4a2610] font-bold'
                              : 'bg-[#fff9eb] border-[#c99b66] text-[#6b3a1b]'
                        }`}
                      >
                        <div className="pixel-font text-[9px] font-bold">DAY {r.day}</div>
                        <div className="mt-0.5 leading-tight">{r.label}</div>
                        <div className="mt-0.5 pixel-font text-[8px]">
                          {claimed ? '✓ DONE' : isNext ? 'READY' : 'LOCKED'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="wood-inner p-2.5 flex flex-col gap-1.5">
                <div className="pixel-font text-[10.5px] font-bold text-[#4a2610]">
                  ☀ DAILY TASKS (RESETS 00:00 UTC)
                </div>
                {daily.map((q) => {
                  const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.targetCount)) * 100));
                  return (
                    <div
                      key={q.questId}
                      className="rounded border border-[#c99b66] bg-[#fff4da] px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-[#3d210f]">
                          {q.title} ({q.progress}/{q.targetCount})
                        </div>
                        <div className="text-[11px] text-[#6b3a1b]">{q.description}</div>
                        <div className="mt-1 w-full h-1.5 rounded-full bg-[#e4c89b] overflow-hidden">
                          <div className="h-full bg-[#d97706]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="pixel-font text-[8.5px] text-[#4a2610]">
                          +{q.reward.bucks}B • +{q.reward.xp}XP
                          {q.reward.freeWater > 0 ? ` • +${q.reward.freeWater}W` : ''}
                        </span>
                        {q.claimed ? (
                          <span className="pixel-font text-[9px] font-bold text-[#2f7d22]">✓ Claimed</span>
                        ) : q.completed ? (
                          <button
                            type="button"
                            data-testid={`hub-claim-${q.questId}`}
                            disabled={busy}
                            onClick={() => onClaimQuest(q)}
                            className="pixel-font px-2.5 py-1 rounded border border-[#1c4f13] bg-[#2f7d22] text-[#f4ffe8] text-[9px] font-bold cursor-pointer"
                          >
                            Claim
                          </button>
                        ) : (
                          <span className="pixel-font text-[9px] text-[#7a4b26]">In Progress</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'achievements' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {(['all', 'ready', 'claimed'] as AchFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAchFilter(f)}
                      className={`zone-chip pixel-font px-2 py-1 text-[9px] ${
                        achFilter === f ? 'active' : ''
                      }`}
                    >
                      {f === 'all'
                        ? `All (${achievements.length})`
                        : f === 'ready'
                          ? `Ready (${readyAchCount})`
                          : `Claimed (${claimedAchCount})`}
                    </button>
                  ))}
                </div>
                <span className="pixel-font text-[9px] text-[#593310]">
                  Cosmetics Unlocked: {unlockedCosmetics.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 auto-rows-max gap-1.5">
                {filteredAchievements.map((ach) => (
                  <div
                    key={ach.questId}
                    data-testid={`ach-card-${ach.questId}`}
                    className="rounded border border-[#c99b66] bg-[#fff4da] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#3d210f] truncate">{ach.title}</div>
                      <div className="text-[10.5px] text-[#6b3a1b]">{ach.description}</div>
                      <div className="text-[10px] text-[#593310] mt-0.5">
                        {ach.progress}/{ach.targetCount} • +{ach.reward.bucks} B
                        {ach.reward.xp > 0 ? `, +${ach.reward.xp} XP` : ''}
                        {ach.reward.cosmeticId ? ' • 🎨 Cosmetic' : ''}
                      </div>
                    </div>
                    {ach.claimed ? (
                      <span className="pixel-font text-[8.5px] font-bold text-[#2f7d22] shrink-0">
                        ✓
                      </span>
                    ) : ach.completed ? (
                      <button
                        type="button"
                        data-testid={`hub-claim-${ach.questId}`}
                        disabled={busy}
                        onClick={() => onClaimQuest(ach)}
                        className="pixel-font px-2 py-1 rounded border border-[#1c4f13] bg-[#2f7d22] text-[#f4ffe8] text-[9px] font-bold cursor-pointer shrink-0"
                      >
                        Claim
                      </button>
                    ) : (
                      <span className="pixel-font text-[8.5px] text-[#8c5a2b] shrink-0">Locked</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'almanac' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 auto-rows-max gap-2">
              {crops.map((crop) => {
                const metrics = getCropAverageMetrics(crop.id);
                const unlocked = profile.level >= crop.unlockLevel;
                return (
                  <div
                    key={crop.id}
                    data-testid={`almanac-crop-${crop.id}`}
                    className="wood-inner p-2.5 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="pixel-font text-[10.5px] font-bold text-[#3d210f]">
                        {crop.name}
                      </span>
                      <span
                        className={`pixel-font text-[8.5px] px-1.5 py-0.5 rounded font-bold ${
                          unlocked
                            ? 'bg-[#e3f7dc] text-[#1f5616]'
                            : 'bg-[#f8e0db] text-[#8c1d18]'
                        }`}
                      >
                        LV {crop.unlockLevel}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#593310]">
                      Seed: {crop.seedCostBucks} B • Water: {crop.waterCost} W • Grow:{' '}
                      {formatGrowthTime(crop.growthSeconds)}
                    </div>
                    <div className="text-[11px] text-[#4a2610]">
                      Yield: {crop.minYield}–{crop.maxYield} (Avg {metrics.avgYield}) • Avg{' '}
                      {metrics.avgBucks} B / {metrics.avgGold.toFixed(2)} HG
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'stats' && (
            <div className="flex flex-col gap-2">
              <div className="wood-inner p-2.5">
                <div className="pixel-font text-[10px] font-bold text-[#4a2610] mb-1.5">
                  💧 BACKED-WATER SOLVENCY LEDGER (D1)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded bg-[#fff4da] p-2 border border-[#c99b66]">
                    <div className="text-[10px] text-[#6b3a1b]">Backed Water Left</div>
                    <div className="font-bold text-[#1f5596]">{profile.backedWaterBalance.toFixed(2)} W</div>
                  </div>
                  <div className="rounded bg-[#fff4da] p-2 border border-[#c99b66]">
                    <div className="text-[10px] text-[#6b3a1b]">Backed Water Spent</div>
                    <div className="font-bold text-[#1f5596]">{profile.backedWaterSpent.toFixed(2)} W</div>
                  </div>
                  <div className="rounded bg-[#fff4da] p-2 border border-[#c99b66]">
                    <div className="text-[10px] text-[#6b3a1b]">Gold Minted Total</div>
                    <div className="font-bold text-[#73420a]">{profile.goldMintedTotal.toFixed(2)} HG</div>
                  </div>
                  <div className="rounded bg-[#fff4da] p-2 border border-[#c99b66]">
                    <div className="text-[10px] text-[#6b3a1b]">Mint Budget ({MAX_GOLD_PER_WATER}/W)</div>
                    <div className="font-bold text-[#2f7d22]">
                      {profile.goldMintBudgetRemaining.toFixed(2)} HG
                    </div>
                  </div>
                </div>
              </div>

              <div className="wood-inner p-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
                {[
                  ['Planted', stats.cropsPlanted],
                  ['Watered', stats.plotsWatered],
                  ['Harvested', stats.cropsHarvested],
                  ['Golden Procs', stats.goldenHarvests],
                  ['Crops Sold', stats.cropsSold],
                  ['Seeds Bought', stats.seedsBought],
                  ['Trees Chopped', stats.treesChopped],
                  ['Barrel Collects', stats.rainBarrelsCollected],
                  ['Truck Orders', stats.truckOrdersCompleted],
                  ['Boat Crates', stats.boatCratesLoaded],
                  ['Well Mini-Games', stats.minigamesCompleted],
                  ['Plots Bought', stats.plotsBought],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded bg-[#fff4da] px-2.5 py-1.5 border border-[#c99b66] flex items-center justify-between"
                  >
                    <span className="text-[#6b3a1b]">{label}</span>
                    <span className="font-bold text-[#3d210f]">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'wheel' && (
            <div data-testid="homestead-wheel-panel" className="flex flex-col gap-3">
              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col sm:flex-row items-center gap-4">
                <div className="relative flex flex-col items-center shrink-0">
                  <div className="text-sm font-bold text-[#9a2e1f] -mb-1 z-10">▼</div>
                  <div
                    className="w-36 h-36 rounded-full border-4 border-[#5a2f15] shadow-md transition-transform duration-700 ease-out"
                    style={{
                      background: `conic-gradient(${wheelGradientStops})`,
                      transform: `rotate(${wheelAngleDeg}deg)`,
                    }}
                  />
                </div>
                <div className="flex-1 flex flex-col gap-2 w-full">
                  <div className="pixel-font text-[11px] font-bold text-[#4a2610]">
                    HARVEST PRIZE WHEEL
                  </div>
                  <div className="text-[11px] text-[#6b3a1b]">
                    Spin free once every 4h or watch a sponsored clip up to {harvestWheel.adDailyCap}×/day.
                    Free Water, Farm Bucks, Seeds &amp; Rainstorm — 0 Gold minted.
                  </div>
                  {wheelRewardText && (
                    <div
                      data-testid="wheel-last-reward"
                      className="pixel-font text-[10px] px-2.5 py-1.5 rounded bg-[#dcfce7] border border-[#16a34a] text-[#14532d] font-bold"
                    >
                      🎉 {wheelRewardText}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 mt-1">
                    <button
                      type="button"
                      data-testid="spin-wheel-free-btn"
                      disabled={busy || !harvestWheel.freeReady}
                      onClick={() => {
                        void onSpinWheel('free').then(handleSpinResult);
                      }}
                      className={`pixel-font px-3 py-1.5 rounded text-[10px] font-bold border ${
                        harvestWheel.freeReady
                          ? 'bg-[#2a7b4f] hover:bg-[#359460] border-[#184d31] text-white'
                          : 'bg-[#d6c2a5] border-[#a88b67] text-[#6b4f34] cursor-not-allowed'
                      }`}
                    >
                      {harvestWheel.freeReady
                        ? '🎡 Free Spin'
                        : `⏳ Free in ${Math.ceil(harvestWheel.freeRemainingSeconds / 60)}m`}
                    </button>
                    <button
                      type="button"
                      data-testid="spin-wheel-ad-btn"
                      disabled={busy || harvestWheel.adSpinsRemaining <= 0}
                      onClick={() => {
                        void onStartWheelAd().then((ad) => {
                          if (ad) setPendingWheelAd(ad);
                        });
                      }}
                      className={`pixel-font px-3 py-1.5 rounded text-[10px] font-bold border ${
                        harvestWheel.adSpinsRemaining > 0
                          ? 'bg-[#0284c7] hover:bg-[#0369a1] border-[#075985] text-white'
                          : 'bg-[#d6c2a5] border-[#a88b67] text-[#6b4f34] cursor-not-allowed'
                      }`}
                    >
                      📺 Ad Spin ({harvestWheel.adSpinsRemaining}/{harvestWheel.adDailyCap})
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  DROP TABLE &amp; EXACT ODDS (EV ≤ 60% TIER-1 CAP)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10.5px]">
                  {harvestWheel.segments.map((seg) => (
                    <div
                      key={seg.id}
                      className="flex items-center justify-between gap-1.5 bg-[#fff7e8] border border-[#d6b180] rounded px-2 py-1"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                          style={{ backgroundColor: seg.colorHex }}
                        />
                        <span className="truncate font-semibold">{seg.label}</span>
                      </span>
                      <span className="font-mono font-bold text-[#5a2f15]">{seg.weight}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'crates' && (
            <div data-testid="homestead-crates-panel" className="flex flex-col gap-3">
              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 flex flex-col gap-1">
                  <div className="pixel-font text-[11px] font-bold text-[#4a2610]">
                    📦 HOMESTEAD MYSTERY CRATE ({profile.mysteryCrate.costBucks} B)
                  </div>
                  <div className="text-[11px] text-[#6b3a1b]">
                    Farm Bucks only — 0 Gold minted. Rare/Epic guaranteed within{' '}
                    {profile.mysteryCrate.pityThreshold} crates!
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span
                      data-testid="crate-pity-counter"
                      className="pixel-font text-[9.5px] px-2 py-0.5 rounded bg-[#fff4da] border border-[#c99b66] font-bold text-[#5a2f15]"
                    >
                      Pity: {profile.mysteryCrate.pityCounter} / {profile.mysteryCrate.pityThreshold}
                    </span>
                    <span className="text-[10.5px] text-[#6b3a1b]">
                      Your Bucks: <b>{profile.farmBucks} B</b>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="open-mystery-crate-btn"
                  disabled={busy || profile.farmBucks < profile.mysteryCrate.costBucks}
                  onClick={() => {
                    void onOpenMysteryCrate().then((res) => {
                      if (!res) return;
                      const pityTag = res.pityTriggered ? ' (Pity Guarantee!)' : '';
                      setCrateDropText(
                        `[${res.drop.rarity.toUpperCase()}] ${res.rewardLabel}${pityTag}`,
                      );
                    });
                  }}
                  className={`pixel-font px-3.5 py-2 rounded text-[10px] font-bold border shrink-0 ${
                    profile.farmBucks >= profile.mysteryCrate.costBucks
                      ? 'bg-[#b45309] hover:bg-[#92400e] border-[#78350f] text-white'
                      : 'bg-[#d6c2a5] border-[#a88b67] text-[#6b4f34] cursor-not-allowed'
                  }`}
                >
                  🎁 Open Crate ({profile.mysteryCrate.costBucks}B)
                </button>
              </div>

              {crateDropText && (
                <div
                  data-testid="crate-last-drop"
                  className="pixel-font text-[10px] px-3 py-2 rounded bg-[#dcfce7] border border-[#16a34a] text-[#14532d] font-bold"
                >
                  ✨ Unboxed: {crateDropText}
                </div>
              )}

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  VISIBLE DROP TABLE &amp; RARITIES
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
                  {profile.mysteryCrate.drops.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 bg-[#fff7e8] border border-[#d6b180] rounded px-2.5 py-1.5"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`pixel-font text-[8px] px-1.5 py-0.5 rounded border uppercase font-bold ${RARITY_BADGE[d.rarity]}`}
                        >
                          {d.rarity}
                        </span>
                        <span className="truncate font-semibold">{d.label}</span>
                      </div>
                      <span className="font-mono font-bold text-[#5a2f15] shrink-0">
                        {d.weight}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'wardrobe' && (
            <div data-testid="homestead-wardrobe-panel" className="flex flex-col gap-3">
              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col gap-2">
                <div className="pixel-font text-[10.5px] font-bold text-[#4a2610]">
                  🪧 CUSTOM FARM NAME SIGN
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    data-testid="farm-sign-input"
                    value={farmSignDraft}
                    maxLength={FARM_SIGN_MAX_LENGTH}
                    onChange={(e) => setFarmSignDraft(e.target.value)}
                    placeholder="Valley Homestead"
                    className="flex-1 bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs font-semibold text-[#3d210f]"
                  />
                  <button
                    type="button"
                    data-testid="save-farm-sign-btn"
                    disabled={busy}
                    onClick={() => {
                      void onUpdateCosmetics({ farmSignText: farmSignDraft });
                    }}
                    className="pixel-font px-3 py-1.5 rounded text-[10px] font-bold bg-[#2a7b4f] hover:bg-[#359460] border border-[#184d31] text-white shrink-0"
                  >
                    Save Sign
                  </button>
                </div>
              </div>

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  🎩 FARMER HATS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
                  {profile.cosmetics.hats.map((hat) => {
                    const equipped = profile.cosmetics.equippedHatId === hat.id;
                    return (
                      <div
                        key={hat.id}
                        className="flex items-center justify-between gap-2 bg-[#fff7e8] border border-[#d6b180] rounded px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 rounded-full shrink-0 border-2"
                            style={{
                              backgroundColor: hat.primaryHex,
                              borderColor: hat.secondaryHex,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{hat.label}</div>
                            <div className="text-[9.5px] text-[#7a4b25] truncate">
                              {hat.unlockHint}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`equip-hat-${hat.id}`}
                          disabled={busy || !hat.unlocked || equipped}
                          onClick={() => {
                            void onUpdateCosmetics({ hatId: hat.id });
                          }}
                          className={`pixel-font px-2 py-1 rounded text-[9px] font-bold border shrink-0 ${
                            equipped
                              ? 'bg-[#2a7b4f] border-[#184d31] text-white'
                              : hat.unlocked
                                ? 'bg-[#d97706] hover:bg-[#b45309] border-[#92400e] text-white'
                                : 'bg-[#e7d8c3] border-[#bda382] text-[#785e42] cursor-not-allowed'
                          }`}
                        >
                          {equipped ? 'Equipped' : hat.unlocked ? 'Equip' : 'Locked'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  👕 SHIRTS &amp; OVERALLS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
                  {profile.cosmetics.shirts.map((shirt) => {
                    const equipped = profile.cosmetics.equippedShirtId === shirt.id;
                    return (
                      <div
                        key={shirt.id}
                        className="flex items-center justify-between gap-2 bg-[#fff7e8] border border-[#d6b180] rounded px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 rounded shrink-0 border-2"
                            style={{
                              backgroundColor: shirt.primaryHex,
                              borderColor: shirt.secondaryHex,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{shirt.label}</div>
                            <div className="text-[9.5px] text-[#7a4b25] truncate">
                              {shirt.unlockHint}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`equip-shirt-${shirt.id}`}
                          disabled={busy || !shirt.unlocked || equipped}
                          onClick={() => {
                            void onUpdateCosmetics({ shirtId: shirt.id });
                          }}
                          className={`pixel-font px-2 py-1 rounded text-[9px] font-bold border shrink-0 ${
                            equipped
                              ? 'bg-[#2a7b4f] border-[#184d31] text-white'
                              : shirt.unlocked
                                ? 'bg-[#d97706] hover:bg-[#b45309] border-[#92400e] text-white'
                                : 'bg-[#e7d8c3] border-[#bda382] text-[#785e42] cursor-not-allowed'
                          }`}
                        >
                          {equipped ? 'Equipped' : shirt.unlocked ? 'Equip' : 'Locked'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'season' && (
            <div data-testid="homestead-season-panel" className="flex flex-col gap-3">
              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="pixel-font text-[11px] font-bold text-[#4a2610]">
                    🎪 {profile.seasonalEvent.title.toUpperCase()}
                  </div>
                  <span className="pixel-font text-[9.5px] px-2 py-0.5 rounded bg-[#fff4da] border border-[#c99b66] font-bold">
                    {profile.seasonalEvent.points} ★ PTS
                  </span>
                </div>
                <div className="text-[11px] text-[#6b3a1b]">{profile.seasonalEvent.subtitle}</div>
                <div className="text-[10.5px] text-[#5d2f14] font-semibold">
                  Week Reset in ~{Math.max(1, Math.floor(profile.seasonalEvent.remainingSeconds / 3600))}h • Rewards Farm Bucks, Seeds &amp; Unbacked Free Water
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {profile.seasonalEvent.tiers.map((tier) => {
                  const canClaim = !tier.claimed && profile.seasonalEvent.points >= tier.requiredPoints;
                  return (
                    <div
                      key={tier.tierIndex}
                      className="bg-[#fff7e8] border border-[#d6b180] rounded p-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px]"
                    >
                      <div>
                        <div className="pixel-font text-[10px] font-bold text-[#4a2610]">
                          {tier.label} ({tier.requiredPoints} ★)
                        </div>
                        <div className="text-[#6b3a1b]">
                          +{tier.rewardBucks} B • +{tier.rewardFreeWater.toFixed(2)} Free W • +{tier.rewardSeedQty}{' '}
                          {CROP_CONFIGS[tier.rewardSeedCropId].name} Seeds
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`claim-season-tier-${tier.tierIndex}`}
                        disabled={busy || !canClaim}
                        onClick={() => {
                          void onClaimSeasonalTier(tier.tierIndex);
                        }}
                        className={`pixel-font px-3 py-1.5 rounded text-[9.5px] font-bold border ${
                          tier.claimed
                            ? 'bg-[#dcfce7] border-[#16a34a] text-[#14532d]'
                            : canClaim
                              ? 'bg-[#2a7b4f] hover:bg-[#359460] border-[#184d31] text-white'
                              : 'bg-[#e7d8c3] border-[#bda382] text-[#785e42] cursor-not-allowed'
                        }`}
                      >
                        {tier.claimed ? '✓ Claimed' : canClaim ? 'Claim Reward' : `Need ${tier.requiredPoints}★`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {pendingWheelAd && (
        <StubAdOverlay
          title="Harvest Wheel Bonus Spin"
          watchSeconds={pendingWheelAd.watchSeconds}
          busy={busy}
          onCancel={() => setPendingWheelAd(null)}
          onClaim={() => {
            const token = pendingWheelAd.token;
            void onSpinWheel('ad', token).then((res) => {
              setPendingWheelAd(null);
              handleSpinResult(res);
            });
          }}
        />
      )}
    </div>
  );
}
