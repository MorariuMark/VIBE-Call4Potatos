import { xpFloorForLevel, type ProfileSnapshot, type TimeOfDay } from '@valleyyield/shared';
import { useEffect, useRef, useState } from 'react';

interface TopBarProps {
  profile: ProfileSnapshot;
  timeOfDay: TimeOfDay;
  rainstorm: boolean;
  devToolsEnabled: boolean;
  editMode: boolean;
  readyPlotCount: number;
  dryPlotCount: number;
  busy?: boolean;
  onFocusReadyPlots: () => void;
  onBatchHarvest: () => void;
  onBatchWater: () => void;
  onOpenFarmModal: (tab: 'shop' | 'shed' | 'barn' | 'orchard' | 'decor') => void;
  onOpenMarket: () => void;
  onOpenWell: () => void;
  onOpenRainBarrel: () => void;
  onOpenHomestead: () => void;
  onOpenProduction: () => void;
  onOpenAnimals: () => void;
  onOpenOrderBoard: () => void;
  onOpenBoatDock: () => void;
  onOpenVisitors: () => void;
  onOpenFishing: () => void;
  onOpenVault: () => void;
  onOpenTitleMenu: () => void;
  onOpenAutoFarm: () => void;
  onOpenWoodpile: () => void;
  onOpenDevModal: () => void;
  onToggleEditMode: () => void;
}

const DIAL_STYLES: Record<
  TimeOfDay,
  { bg: string; orbColor: string; top: string; left: string; handRot: string; label: string }
> = {
  day: {
    bg: 'linear-gradient(180deg, #5cc2ff 0%, #aee0ff 100%)',
    orbColor: '#ffe24a',
    top: '6px',
    left: '20px',
    handRot: '32deg',
    label: 'Spring',
  },
  sunset: {
    bg: 'linear-gradient(180deg, #e86c43 0%, #ffc06e 100%)',
    orbColor: '#ff9d3b',
    top: '16px',
    left: '22px',
    handRot: '95deg',
    label: 'Dusk',
  },
  night: {
    bg: 'linear-gradient(180deg, #16204a 0%, #2a3a78 100%)',
    orbColor: '#eef5ff',
    top: '8px',
    left: '7px',
    handRot: '-45deg',
    label: 'Night',
  },
};

export function TopBar({
  profile,
  timeOfDay,
  rainstorm,
  devToolsEnabled,
  editMode,
  readyPlotCount,
  dryPlotCount,
  busy = false,
  onFocusReadyPlots,
  onBatchHarvest,
  onBatchWater,
  onOpenFarmModal,
  onOpenMarket,
  onOpenWell,
  onOpenRainBarrel,
  onOpenHomestead,
  onOpenProduction,
  onOpenAnimals,
  onOpenOrderBoard,
  onOpenBoatDock,
  onOpenVisitors,
  onOpenFishing,
  onOpenAutoFarm,
  onOpenVault,
  onOpenTitleMenu,
  onOpenWoodpile,
  onOpenDevModal,
  onToggleEditMode,
}: TopBarProps) {
  const dial = DIAL_STYLES[timeOfDay];
  const hubReady =
    profile.quests.dailyStreak.canClaimToday ||
    profile.quests.daily.some((q) => q.completed && !q.claimed) ||
    profile.quests.achievements.some((a) => a.completed && !a.claimed);
  const craftReady =
    profile.buildings.some((b) => b.jobs.some((j) => j.status === 'ready')) ||
    profile.quarry.canMine;
  const animalsAlert = profile.animalPens.some(
    (p) => p.status === 'ready' || p.status === 'dormant',
  );
  const levelFloor = xpFloorForLevel(profile.level);
  const xpIntoLevel = Math.max(0, profile.xp - levelFloor);
  const xpSpan =
    profile.nextLevelXp !== null ? Math.max(1, profile.nextLevelXp - levelFloor) : 1;
  const xpProgressPct =
    profile.nextLevelXp !== null
      ? Math.max(0, Math.min(100, Math.round((xpIntoLevel / xpSpan) * 100)))
      : 100;
  const prevRef = useRef({
    water: profile.water,
    wood: profile.wood,
    farmBucks: profile.farmBucks,
    harvestGold: profile.harvestGold,
  });
  const [pop, setPop] = useState<{ water?: boolean; wood?: boolean; bucks?: boolean; gold?: boolean }>({});
  const [stormSecondsLeft, setStormSecondsLeft] = useState<number>(() =>
    profile.rainstormBoost.active ? profile.rainstormBoost.remainingSeconds : 0,
  );

  useEffect(() => {
    if (!profile.rainstormBoost.active || profile.rainstormBoost.remainingSeconds <= 0) {
      setStormSecondsLeft(0);
      return;
    }
    const localEndMs = Date.now() + profile.rainstormBoost.remainingSeconds * 1000;
    const syncRemaining = () => {
      setStormSecondsLeft(Math.max(0, Math.ceil((localEndMs - Date.now()) / 1000)));
    };
    syncRemaining();
    const id = window.setInterval(syncRemaining, 1000);
    return () => window.clearInterval(id);
  }, [profile.rainstormBoost.active, profile.rainstormBoost.remainingSeconds, profile.rainstormBoost.endsAtMs]);

  useEffect(() => {
    const prev = prevRef.current;
    const nextPop: { water?: boolean; wood?: boolean; bucks?: boolean; gold?: boolean } = {};
    if (profile.water > prev.water + 1e-6) nextPop.water = true;
    if (profile.wood > prev.wood) nextPop.wood = true;
    if (profile.farmBucks > prev.farmBucks) nextPop.bucks = true;
    if (profile.harvestGold > prev.harvestGold + 1e-6) nextPop.gold = true;
    prevRef.current = {
      water: profile.water,
      wood: profile.wood,
      farmBucks: profile.farmBucks,
      harvestGold: profile.harvestGold,
    };
    if (Object.keys(nextPop).length === 0) return;
    setPop(nextPop);
    const id = window.setTimeout(() => setPop({}), 450);
    return () => window.clearTimeout(id);
  }, [profile.water, profile.wood, profile.farmBucks, profile.harvestGold]);

  return (
    <div
      data-testid="hud-topbar"
      className="pointer-events-auto absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-20 flex flex-col items-end gap-1.5 max-w-[calc(100%-20px)] sm:max-w-[calc(100%-216px)]"
    >
      <div className="wood-panel p-1.5 flex items-center gap-2">
        <div
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-full border-[3px] border-[#4a260f] relative overflow-hidden shrink-0 shadow-inner"
          style={{ background: dial.bg }}
        >
          <div
            className="w-3 h-3 rounded-full border border-[#b57310] absolute transition-all duration-500"
            style={{ background: dial.orbColor, top: dial.top, left: dial.left }}
          />
          <div
            className="w-1 h-4 sm:h-5 bg-[#4a260f] absolute bottom-1/2 left-1/2 -translate-x-1/2 origin-bottom transition-transform duration-500"
            style={{ transform: `translateX(-50%) rotate(${dial.handRot})` }}
          />
          <div className="w-2 h-2 rounded-full bg-[#4a260f] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        </div>

        <div className="flex flex-col gap-1 min-w-[128px] sm:min-w-[154px]">
          <div className="wood-inner px-2 py-0.5 flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="pixel-font text-[9px] sm:text-[10px] text-[#4a2610] font-bold">
                LV {profile.level}
              </span>
              <span className="pixel-font text-[8.5px] sm:text-[9.5px] text-[#6b3a1b] truncate max-w-[92px]">
                {profile.name} • {dial.label}
              </span>
            </div>
            <div
              data-testid="hud-farm-sign"
              title={`Homestead Sign: ${profile.cosmetics.farmSignText}`}
              className="pixel-font text-[8px] text-[#5d3015] truncate max-w-[144px]"
            >
              🪧 {profile.cosmetics.farmSignText}
            </div>
            <div
              data-testid="hud-xp-bar"
              title={
                profile.nextLevelXp !== null
                  ? `XP: ${profile.xp} / ${profile.nextLevelXp}`
                  : `Max Level (${profile.xp} XP)`
              }
              className="w-full h-1.5 rounded-full bg-[#d8b888] border border-[#8c5a2b]/60 overflow-hidden"
            >
              <div
                className="h-full bg-[#44b83b] transition-all duration-300"
                style={{ width: `${xpProgressPct}%` }}
              />
            </div>
          </div>

          <div className="wood-inner px-2 py-0.5 flex items-center justify-between gap-2">
            <span
              data-testid="hud-water"
              className={`pixel-font text-[9px] sm:text-[10px] text-[#2864b8] font-bold ${pop.water ? 'hud-pop' : ''}`}
            >
              💧 {profile.water.toFixed(1)} W
            </span>
            <button
              type="button"
              data-testid="hud-wood"
              onClick={onOpenWoodpile}
              title="Open Woodpile Storage"
              className={`pixel-font text-[9px] sm:text-[10px] text-[#593310] font-bold hover:brightness-110 cursor-pointer ${pop.wood ? 'hud-pop' : ''}`}
            >
              🪵 {profile.wood}/{profile.woodpileCapacity}
            </button>
          </div>
        </div>
      </div>

      <div className="wood-panel px-2 py-1 flex items-center gap-1.5 text-[9px] sm:text-[10px]">
        <div
          className={`wood-inner px-1.5 py-0.5 flex items-center gap-1 ${pop.bucks ? 'hud-pop' : ''}`}
          title="Farm Bucks (Soft)"
        >
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#5ec746] border border-[#245916]" />
          <span data-testid="hud-bucks" className="pixel-font text-[#2c591a] font-bold">
            {profile.farmBucks} B
          </span>
        </div>
        <button
          type="button"
          data-testid="open-vault-btn"
          onClick={onOpenVault}
          className={`wood-inner px-1.5 py-0.5 flex items-center gap-1 hover:brightness-105 cursor-pointer ${pop.gold ? 'hud-pop' : ''}`}
          title="Open Valley Vault (Offerwalls, Account & Cashout)"
        >
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ffd447] border border-[#995c14]" />
          <span data-testid="hud-gold" className="pixel-font text-[#73420a] font-bold">
            {profile.harvestGold.toFixed(2)} HG
          </span>
        </button>
        <button
          type="button"
          data-testid="hud-shed-btn"
          onClick={() => onOpenFarmModal('shed')}
          className="wood-inner px-1.5 py-0.5 hidden sm:flex items-center gap-1 hover:brightness-105 cursor-pointer"
          title="Open Shed & Market"
        >
          <span className="pixel-font text-[#4a2610]">
            📦 {profile.shedUsed}/{profile.shedCapacity}
          </span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
        <button
          type="button"
          data-testid="toggle-edit-mode-btn"
          onClick={onToggleEditMode}
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${editMode ? 'active' : ''}`}
        >
          📐 Edit
        </button>
        <button
          type="button"
          data-testid="open-market-btn"
          onClick={onOpenMarket}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          🏪 Market
        </button>
        <button
          type="button"
          data-testid="open-shop-btn"
          onClick={() => onOpenFarmModal('shop')}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          🏗 Build
        </button>
        <button
          type="button"
          data-testid="open-farm-modal-btn"
          onClick={() => onOpenFarmModal('shed')}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          📦 Farm
        </button>
        <button
          type="button"
          data-testid="open-craft-btn"
          onClick={onOpenProduction}
          title="Craft Stations, Quarry Mine & Forge Tools"
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${
            craftReady ? 'border-[#d99b1e]' : ''
          }`}
        >
          🏭 Craft{craftReady ? '!' : ''}
        </button>
        <button
          type="button"
          data-testid="open-animals-btn"
          onClick={onOpenAnimals}
          title="Red Barn & Animal Pastures"
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${
            animalsAlert ? 'border-[#2f7d22]' : ''
          }`}
        >
          🐄 Animals{animalsAlert ? '!' : ''}
        </button>
        <button
          type="button"
          data-testid="open-well-btn"
          onClick={onOpenWell}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          💧 Well
        </button>
        <button
          type="button"
          data-testid="open-rain-barrel-btn"
          onClick={onOpenRainBarrel}
          title="Rain Barrel (Passive Free Water)"
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${
            profile.rainBarrel.storedWater >= 1.0 ? 'border-[#3594f2]' : ''
          }`}
        >
          🛢️ {profile.rainBarrel.storedWater.toFixed(1)}W
        </button>
        <button
          type="button"
          data-testid="open-homestead-btn"
          onClick={onOpenHomestead}
          title="Homestead Hub (Daily Streak, Almanac, Achievements)"
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${
            hubReady ? 'border-[#2f7d22]' : ''
          }`}
        >
          🏠 Hub{hubReady ? '!' : ''}
        </button>
        <button
          type="button"
          data-testid="open-orders-btn"
          onClick={onOpenOrderBoard}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          🚚 Orders
        </button>
        <button
          type="button"
          data-testid="open-boat-dock-btn"
          onClick={onOpenBoatDock}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          ⛵ Boat
        </button>
        <button
          type="button"
          data-testid="open-fishing-btn"
          onClick={onOpenFishing}
          title="River Dock Fishing Minigame"
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          🎣 Fish
        </button>
        <button
          type="button"
          data-testid="open-visitors-btn"
          onClick={onOpenVisitors}
          title="Villager Visitors at Homestead Gate"
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          🧑‍🌾 Gate ({profile.visitors.length})
        </button>
        <button
          type="button"
          data-testid="open-auto-farm-btn"
          onClick={onOpenAutoFarm}
          title="Auto-Harvest & Auto-Plant Settings"
          className={`zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow ${
            profile.autoHarvest ? 'active' : ''
          }`}
        >
          🤖 Auto
        </button>
        {devToolsEnabled && (
          <button
            type="button"
            data-testid="open-dev-modal-btn"
            onClick={onOpenDevModal}
            className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
          >
            🛠 Dev
          </button>
        )}
        <button
          type="button"
          data-testid="open-title-menu-btn"
          aria-label="Open Main Menu"
          onClick={onOpenTitleMenu}
          className="zone-chip pixel-font px-1.5 sm:px-2 py-1 font-bold shadow"
        >
          ☰ Menu
        </button>
      </div>

      {(readyPlotCount > 0 || dryPlotCount > 0) && (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {readyPlotCount > 0 && (
            <>
              <button
                type="button"
                data-testid="hud-ready-chip"
                onClick={onFocusReadyPlots}
                className="wood-panel px-2 py-1 pixel-font text-[9.5px] text-[#225c16] font-bold border-2 border-[#7ae053] hover:brightness-105 cursor-pointer shadow"
              >
                🌾 {readyPlotCount} Ready
              </button>
              <button
                type="button"
                data-testid="batch-harvest-btn"
                disabled={busy}
                onClick={onBatchHarvest}
                className="zone-chip active pixel-font px-2 py-1 font-bold shadow disabled:opacity-50"
              >
                ⚡ Harvest All
              </button>
            </>
          )}
          {dryPlotCount > 0 && (
            <button
              type="button"
              data-testid="batch-water-btn"
              disabled={busy}
              onClick={onBatchWater}
              className="zone-chip pixel-font px-2 py-1 font-bold shadow bg-[#d4ecff] text-[#123d73] border-[#2864b8] disabled:opacity-50"
            >
              💧 Water All ({dryPlotCount})
            </button>
          )}
        </div>
      )}

      {(stormSecondsLeft > 0 || rainstorm) && (
        <div
          data-testid="rainstorm-hud-timer"
          className="wood-panel px-2 py-0.5 pixel-font text-[9px] text-[#1c4b82] font-bold"
        >
          {stormSecondsLeft > 0
            ? `⛈️ 20× RAINSTORM (${String(Math.floor(stormSecondsLeft / 60)).padStart(2, '0')}:${String(stormSecondsLeft % 60).padStart(2, '0')} • SPEED ONLY)`
            : '🌧 20× RAINSTORM PREVIEW (SPEED ONLY)'}
        </div>
      )}
    </div>
  );
}
