import {
  CROP_CONFIGS,
  MAX_GOLD_PER_WATER,
  getCropAverageMetrics,
  type CropId,
  type ProfileSnapshot,
  type QuestProgressSnapshot,
} from '@valleyyield/shared';
import { useState } from 'react';

interface HomesteadHubModalProps {
  profile: ProfileSnapshot;
  busy: boolean;
  onClose: () => void;
  onClaimDailyStreak: () => void;
  onClaimQuest: (quest: QuestProgressSnapshot) => void;
}

type HubTab = 'daily' | 'achievements' | 'almanac' | 'stats';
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
}: HomesteadHubModalProps) {
  const [tab, setTab] = useState<HubTab>('daily');
  const [achFilter, setAchFilter] = useState<AchFilter>('all');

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

  return (
    <div
      data-testid="homestead-hub-modal"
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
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
        </div>
      </div>
    </div>
  );
}
