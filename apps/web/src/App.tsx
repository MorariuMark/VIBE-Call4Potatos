import {
  ANIMAL_PEN_DEFS,
  BUILDING_DEFS,
  CROP_CONFIGS,
  FARM_ZONES,
  ITEM_DEFS,
  SPRINKLER_CONFIG,
  evaluatePlotState,
  footprintsOverlap,
  getDirtPlotCostBucks,
  isPlacementInsideZone,
  type CameraPresetId,
  type CropId,
  type DevPatchProfileRequest,
  type GridRotation,
  type HotbarToolId,
  type PlacementRecord,
  type PlotBatchAction,
  type ProfileSnapshot,
  type ProfileSummary,
  type QuestFocusTarget,
  type QuestProgressSnapshot,
  type TimeOfDay,
  type UpdateAutoFarmRequest,
  type VisualFilterSettings,
} from '@valleyyield/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiClient } from './api/client.js';
import {
  loadAudioSettings,
  saveAudioSettings,
  type AudioSettings,
} from './audio/audioSettings.js';
import { FarmAudioEngine } from './audio/FarmAudioEngine.js';
import {
  DesktopSidebarAdSlot,
  DesktopTopAdSlot,
  MobileBottomAdSlot,
} from './components/AdPlaceholders.js';
import { AnimalBarnModal } from './components/AnimalBarnModal.js';
import { AutoFarmModal } from './components/AutoFarmModal.js';
import { BoatDockModal } from './components/BoatDockModal.js';
import { DevProfileInspector } from './components/DevProfileInspector.js';
import { EditModeBar } from './components/EditModeBar.js';
import { FarmModal, type FarmModalTab } from './components/FarmModal.js';
import {
  FloatingRewardsLayer,
  type FloatingRewardItem,
  type FloatingRewardTone,
} from './components/FloatingRewardsLayer.js';
import { FpsCounter } from './components/FpsCounter.js';
import { GraphicsDrawer } from './components/GraphicsDrawer.js';
import { HomesteadHubModal } from './components/HomesteadHubModal.js';
import { Hotbar, buildHotbarShortcutEntries, toolIdToCropId } from './components/Hotbar.js';
import { LevelUpModal } from './components/LevelUpModal.js';
import { MarketModal } from './components/MarketModal.js';
import { OfflineSummaryModal } from './components/OfflineSummaryModal.js';
import { OrderBoardModal } from './components/OrderBoardModal.js';
import { PlotResourceModal } from './components/PlotResourceModal.js';
import { ProductionModal, type ProductionHubTab } from './components/ProductionModal.js';
import { QuestHudTracker } from './components/QuestHudTracker.js';
import { RainBarrelModal } from './components/RainBarrelModal.js';
import { SprinklerModal } from './components/SprinklerModal.js';
import { TopBar } from './components/TopBar.js';
import { TutorialOverlay } from './components/TutorialOverlay.js';
import { ValleyMapPanel } from './components/ValleyMapPanel.js';
import { VillagersModal } from './components/VillagersModal.js';
import { VaultModal } from './components/VaultModal.js';
import { TitleScreenModal } from './components/TitleScreenModal.js';
import { FishingModal } from './components/FishingModal.js';
import { WellMinigameModal } from './components/WellMinigameModal.js';
import { WoodpileModal } from './components/WoodpileModal.js';
import { WorldEventBanner } from './components/WorldEventBanner.js';
import { WorldStatusOverlay } from './components/WorldStatusOverlay.js';
import type { PerfStats } from './scene/PerformanceGuard.js';
import {
  ValleySceneManager,
  type EmptyPlotHoverInfo,
  type LockedZoneClickInfo,
} from './scene/ValleySceneManager.js';
import { formatDomainError, type ToastActionKind } from './utils/errorMessages.js';
import { getLocalClockTimeOfDay, loadUiSettings, saveUiSettings } from './utils/uiSettings.js';

interface ToastState {
  message: string;
  action?: { label: string; kind: ToastActionKind };
}

const PROFILE_STORAGE_KEY = 'valleyyield_profile_id';
const PENDING_PLOT_ID = '__pending_plot__';
const PENDING_SPRINKLER_ID = '__pending_sprinkler__';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<ValleySceneManager | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [sceneReady, setSceneReady] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [levelUpLevel, setLevelUpLevel] = useState<number | null>(null);
  const [devToolsEnabled, setDevToolsEnabled] = useState(false);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [profile, setProfile] = useState<ProfileSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const [farmModalTab, setFarmModalTab] = useState<FarmModalTab | null>(null);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [wellModalOpen, setWellModalOpen] = useState(false);
  const [rainBarrelModalOpen, setRainBarrelModalOpen] = useState(false);
  const [homesteadHubOpen, setHomesteadHubOpen] = useState(false);
  const [marketModalOpen, setMarketModalOpen] = useState(false);
  const [woodpileModalOpen, setWoodpileModalOpen] = useState(false);
  const [autoFarmModalOpen, setAutoFarmModalOpen] = useState(false);
  const [orderBoardOpen, setOrderBoardOpen] = useState(false);
  const [boatDockOpen, setBoatDockOpen] = useState(false);
  const [visitorsModalOpen, setVisitorsModalOpen] = useState(false);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [fishingModalOpen, setFishingModalOpen] = useState(false);
  const [titleScreenOpen, setTitleScreenOpen] = useState<boolean>(
    () => localStorage.getItem(PROFILE_STORAGE_KEY) === null,
  );
  const [productionTab, setProductionTab] = useState<ProductionHubTab | null>(null);
  const [animalBarnOpen, setAnimalBarnOpen] = useState(false);
  const [selectedSprinklerId, setSelectedSprinklerId] = useState<string | null>(null);
  const pendingSprinklerWaterRef = useRef<number>(0);
  const autoFarmRunningRef = useRef(false);
  const autoFarmShedBlockedRef = useRef(false);
  const [choppingTasks, setChoppingTasks] = useState<
    Array<{ treeId: string; endsAtMs: number; totalMs: number }>
  >([]);
  const [chopNowMs, setChopNowMs] = useState(() => Date.now());
  const choppingTasksRef = useRef(choppingTasks);
  choppingTasksRef.current = choppingTasks;

  const [editMode, setEditMode] = useState(false);
  const [editCloseWarningOpen, setEditCloseWarningOpen] = useState(false);
  const [draftPlacements, setDraftPlacements] = useState<PlacementRecord[]>([]);
  const [selectedEditId, setSelectedEditId] = useState<string | null>(null);
  const [hoverEmptyPlot, setHoverEmptyPlot] = useState<EmptyPlotHoverInfo | null>(null);
  const [selectedLockedZone, setSelectedLockedZone] = useState<LockedZoneClickInfo | null>(null);

  const [activeTool, setActiveTool] = useState<HotbarToolId>('wheat_seeds');
  const [initialUi] = useState(() =>
    loadUiSettings(typeof window !== 'undefined' ? window.innerWidth : 1280),
  );
  const [activePreset, setActivePreset] = useState<CameraPresetId>(initialUi.preset);
  const [lockToDay, setLockToDay] = useState<boolean>(initialUi.lockToDay);
  const lockToDayRef = useRef(lockToDay);
  lockToDayRef.current = lockToDay;
  const manualTimeOverrideRef = useRef(false);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() =>
    initialUi.lockToDay ? 'day' : getLocalClockTimeOfDay(),
  );
  const [rainstorm, setRainstorm] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [perfStats, setPerfStats] = useState<PerfStats | null>(null);
  const [filters, setFilters] = useState<VisualFilterSettings>(initialUi.filters);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const activePresetRef = useRef(activePreset);
  activePresetRef.current = activePreset;
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => loadAudioSettings());
  const audioRef = useRef<FarmAudioEngine | null>(null);
  const [floatingRewards, setFloatingRewards] = useState<FloatingRewardItem[]>([]);
  const rewardIdRef = useRef(1);

  const profileRef = useRef<ProfileSnapshot | null>(null);
  profileRef.current = profile;
  const activeToolRef = useRef<HotbarToolId>(activeTool);
  activeToolRef.current = activeTool;
  const busyRef = useRef(false);
  busyRef.current = busy;
  const draftPlacementsRef = useRef<PlacementRecord[]>([]);
  draftPlacementsRef.current = draftPlacements;
  const serverClockOffsetRef = useRef<number>(0);

  useEffect(() => {
    const engine = new FarmAudioEngine(audioSettings);
    audioRef.current = engine;
    const onFirstGesture = () => {
      engine.unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      engine.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setSettings(audioSettings);
  }, [audioSettings]);

  useEffect(() => {
    audioRef.current?.setTimeOfDay(timeOfDay);
  }, [timeOfDay]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!lockToDayRef.current && !manualTimeOverrideRef.current) {
        const realPhase = getLocalClockTimeOfDay();
        setTimeOfDay((prev) => (prev !== realPhase ? realPhase : prev));
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    audioRef.current?.setPaused(wellModalOpen || !isPlaying);
  }, [wellModalOpen, isPlaying]);

  useEffect(() => {
    autoFarmShedBlockedRef.current = false;
  }, [profile?.shedUsed, profile?.shedCapacity, profile?.autoHarvest]);

  const showToast = useCallback(
    (message: string, action?: { label: string; kind: ToastActionKind }) => {
      setToast({ message, action });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, action ? 3600 : 2200);
    },
    [],
  );

  const pushFloatingReward = useCallback(
    (text: string, tone: FloatingRewardTone, xPct = 50, yPct = 44) => {
      const id = rewardIdRef.current++;
      const jitterX = Math.max(15, Math.min(85, xPct + ((id % 3) - 1) * 5));
      const jitterY = Math.max(18, Math.min(72, yPct + ((id % 2) === 0 ? -3 : 2)));
      setFloatingRewards((prev) => [...prev.slice(-8), { id, text, tone, xPct: jitterX, yPct: jitterY }]);
      window.setTimeout(() => {
        setFloatingRewards((prev) => prev.filter((item) => item.id !== id));
      }, 1400);
    },
    [],
  );

  const syncWorldToSnapshot = useCallback((snap: ProfileSnapshot) => {
    const mgr = managerRef.current;
    if (!mgr) return;
    mgr.syncPlacements(snap.placements, snap.unlockedZones);
    mgr.setSprinklersState(snap.sprinklers);
    for (const pl of snap.plots) {
      mgr.setPlotStage(pl.plotId, pl.stage, pl.cropId, pl.progress);
    }
    for (const tree of snap.forestTrees) {
      mgr.setForestTreeStanding(tree.treeId, tree.isStanding);
    }
    mgr.setBarnRepaired(snap.barnRepaired);
    mgr.setAnimalPensState(snap.animalPens);
    mgr.setOrchardTreesState(snap.orchardTrees);
    mgr.setVisitorsState(snap.visitors);

    const eqHat = snap.cosmetics.hats.find((h) => h.id === snap.cosmetics.equippedHatId);
    const eqShirt = snap.cosmetics.shirts.find((s) => s.id === snap.cosmetics.equippedShirtId);
    if (eqHat && eqShirt) {
      mgr.setFarmerCosmetics(eqHat.primaryHex, eqHat.secondaryHex, eqShirt.primaryHex, eqShirt.secondaryHex);
    }

    const activeOrder = snap.truckOrders.find((o) => o.status === 'loading');
    let truckRatio = 0;
    if (activeOrder) {
      const req = activeOrder.items.reduce((sum, it) => sum + it.requiredQty, 0);
      const del = activeOrder.items.reduce((sum, it) => sum + it.deliveredQty, 0);
      truckRatio = req > 0 ? del / req : 0;
    }
    const boatFilled = snap.boatContract.crates.filter((c) => c.filled).length;
    mgr.syncDeliveryState(
      truckRatio,
      snap.boatContract.status,
      boatFilled,
      snap.boatContract.crates.length,
    );
  }, []);

  const applySnapshot = useCallback(
    (snap: ProfileSnapshot) => {
      const prev = profileRef.current;
      if (prev && prev.id === snap.id && snap.level > prev.level) {
        audioRef.current?.playLevelUp();
        setLevelUpLevel(snap.level);
      }
      serverClockOffsetRef.current = snap.serverTimeMs - Date.now();
      setProfile(snap);
      localStorage.setItem(PROFILE_STORAGE_KEY, snap.id);
      syncWorldToSnapshot(snap);
    },
    [syncWorldToSnapshot],
  );

  const refreshProfile = useCallback(
    async (profileId: string) => {
      const [{ profile: snap }, { profiles: list }] = await Promise.all([
        apiClient.getProfile(profileId),
        apiClient.listProfiles(),
      ]);
      setProfiles(list);
      applySnapshot(snap);
    },
    [applySnapshot],
  );

  const runAction = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        audioRef.current?.playError();
        if (err instanceof ApiError) {
          const friendly = formatDomainError(err.code, err.message);
          showToast(friendly.message, friendly.action);
        } else {
          showToast('Server request failed');
        }
      } finally {
        setBusy(false);
      }
    },
    [showToast],
  );

  // Initial load from SQLite server
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [health, listRes] = await Promise.all([
          apiClient.health(),
          apiClient.listProfiles(),
        ]);
        if (cancelled) return;
        setDevToolsEnabled(health.devToolsEnabled);
        setProfiles(listRes.profiles);
        const savedId = localStorage.getItem(PROFILE_STORAGE_KEY);
        const target =
          listRes.profiles.find((p) => p.id === savedId) ?? listRes.profiles[0];
        if (target) {
          const { profile: snap } = await apiClient.getProfile(target.id);
          if (!cancelled) applySnapshot(snap);
        }
      } catch {
        if (!cancelled) showToast('Failed to connect to ValleyYield server');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applySnapshot, showToast]);

  const triggerAutoFarm = useCallback(
    async (profileId: string) => {
      if (autoFarmRunningRef.current) return;
      autoFarmRunningRef.current = true;
      try {
        const res = await apiClient.runAutoFarm(profileId);
        applySnapshot(res.profile);
        autoFarmShedBlockedRef.current = res.shedFull;
        if (res.harvestedCount > 0) {
          const first = res.harvestedDetails[0];
          if (first) {
            managerRef.current?.performFarmerAction(
              first.plotId,
              first.replantedCropId ? 'plant' : 'harvest',
              false,
            );
          }
          const parts = [`Auto-harvested ${res.harvestedCount} plot(s)`];
          if (res.plantedCount > 0) {
            parts.push(`planted ${res.plantedCount} (dry)`);
          } else if (res.outOfSeeds) {
            parts.push('out of seeds for replant');
          }
          if (res.shedFull) {
            parts.push('shed full on remaining');
          }
          showToast(parts.join(' • '));
        } else if (res.shedFull) {
          showToast('Auto-harvest paused: Shed is full!');
        }
      } catch {
        // Ignore transient background auto-farm errors; next tick or manual action will retry
      } finally {
        autoFarmRunningRef.current = false;
      }
    },
    [applySnapshot, showToast],
  );

  // 1s client display tick to detect crop maturity / decay / tree respawn transitions and re-sync from server
  useEffect(() => {
    const timer = window.setInterval(() => {
      const snap = profileRef.current;
      if (!snap) return;
      const estimatedServerNow = Date.now() + serverClockOffsetRef.current;
      let changed = false;
      let hasMaturePlot = false;

      for (const pl of snap.plots) {
        const next = evaluatePlotState(
          { cropId: pl.cropId, plantedAtMs: pl.plantedAtMs, wateredAtMs: pl.wateredAtMs },
          estimatedServerNow,
          snap.rainstormBoost.windows,
        );
        if (next.stage === 'mature') {
          hasMaturePlot = true;
        }
        if (next.stage !== pl.stage) {
          changed = true;
        }
      }

      if (snap.autoHarvest && hasMaturePlot && !autoFarmShedBlockedRef.current) {
        void triggerAutoFarm(snap.id);
        return;
      }

      if (!changed) {
        for (const t of snap.forestTrees) {
          if (!t.isStanding && t.respawnAtMs !== null && estimatedServerNow >= t.respawnAtMs) {
            changed = true;
            break;
          }
        }
      }

      if (!changed) {
        if (
          snap.boatContract.status === 'away' &&
          snap.boatContract.nextArrivalAtMs !== null &&
          estimatedServerNow >= snap.boatContract.nextArrivalAtMs
        ) {
          changed = true;
        } else if (
          snap.boatContract.status === 'docked' &&
          estimatedServerNow >= snap.boatContract.expiresAtMs &&
          !snap.boatContract.crates.some((c) => c.deliveredQty > 0)
        ) {
          changed = true;
        }
      }

      if (!changed) {
        for (const b of snap.buildings) {
          if (b.jobs.some((j) => j.status !== 'ready' && estimatedServerNow >= j.completesAtMs)) {
            changed = true;
            break;
          }
        }
      }

      if (!changed) {
        for (const pen of snap.animalPens) {
          if (
            (pen.status === 'producing' &&
              pen.readyAtMs !== null &&
              estimatedServerNow >= pen.readyAtMs) ||
            (pen.status !== 'dormant' &&
              pen.dormantAtMs !== null &&
              estimatedServerNow >= pen.dormantAtMs)
          ) {
            changed = true;
            break;
          }
        }
      }

      if (!changed) {
        for (const tree of snap.orchardTrees) {
          if (
            tree.status === 'growing' &&
            tree.readyAtMs !== null &&
            estimatedServerNow >= tree.readyAtMs
          ) {
            changed = true;
            break;
          }
        }
      }

      if (
        !changed &&
        snap.rainstormBoost.active &&
        snap.rainstormBoost.endsAtMs !== null &&
        estimatedServerNow >= snap.rainstormBoost.endsAtMs
      ) {
        changed = true;
      }

      if (changed) {
        void refreshProfile(snap.id);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [refreshProfile, triggerAutoFarm]);

  const handlePlantPlot = useCallback(
    (plotId: string, cropId: CropId) => {
      const snap = profileRef.current;
      if (!snap) return;
      void runAction(async () => {
        const res = await apiClient.plantCrop(snap.id, plotId, cropId);
        applySnapshot(res.profile);
        audioRef.current?.playPlant();
        managerRef.current?.performFarmerAction(plotId, 'plant', true);
        showToast(`Planted ${CROP_CONFIGS[cropId].name}! Water within 2h.`);
      });
    },
    [applySnapshot, runAction, showToast],
  );

  const handleWaterPlot = useCallback(
    (plotId: string) => {
      const snap = profileRef.current;
      if (!snap) return;
      void runAction(async () => {
        const res = await apiClient.waterPlot(snap.id, plotId);
        applySnapshot(res.profile);
        audioRef.current?.playWater();
        managerRef.current?.performFarmerAction(plotId, 'water', true);
        showToast('Plot watered! Crop is growing.');
      });
    },
    [applySnapshot, runAction, showToast],
  );

  const handleHarvestPlot = useCallback(
    (plotId: string) => {
      const snap = profileRef.current;
      if (!snap) return;
      void runAction(async () => {
        const res = await apiClient.harvestPlot(snap.id, plotId);
        applySnapshot(res.profile);
        if (res.harvested.goldenHarvest) {
          audioRef.current?.playGoldenHarvest();
          pushFloatingReward(
            `✨ GOLDEN HARVEST! +${res.harvested.bonusBucks} B`,
            'golden',
            50,
            36,
          );
        } else {
          audioRef.current?.playHarvest();
        }
        pushFloatingReward(
          `+${res.harvested.quantity} ${CROP_CONFIGS[res.harvested.cropId].name}`,
          'crop',
          44,
          46,
        );
        pushFloatingReward(`+${res.harvested.xpGained} XP`, 'xp', 54, 42);
        managerRef.current?.performFarmerAction(plotId, 'harvest', true);
        showToast(
          res.harvested.goldenHarvest
            ? `✨ Golden Harvest! ${res.harvested.quantity} ${CROP_CONFIGS[res.harvested.cropId].name} (+${res.harvested.bonusBucks} B, +${res.harvested.xpGained} XP)`
            : `Harvested ${res.harvested.quantity} ${CROP_CONFIGS[res.harvested.cropId].name}! (+${res.harvested.xpGained} XP)`,
        );
      });
    },
    [applySnapshot, pushFloatingReward, runAction, showToast],
  );

  const handleCompostPlot = useCallback(
    (plotId: string) => {
      const snap = profileRef.current;
      if (!snap) return;
      void runAction(async () => {
        const res = await apiClient.compostPlot(snap.id, plotId);
        applySnapshot(res.profile);
        audioRef.current?.playPlant();
        pushFloatingReward('+2 B', 'bucks', 48, 44);
        managerRef.current?.performFarmerAction(plotId, 'compost', true);
        showToast('Composted withered crop (+2 B, +1 Wheat Seed, 0 HG)');
      });
    },
    [applySnapshot, pushFloatingReward, runAction, showToast],
  );

  const handleStarterPlotClick = useCallback(
    (plotId: string) => {
      setFarmModalTab(null);
      setDevModalOpen(false);
      setWellModalOpen(false);
      setMarketModalOpen(false);
      setWoodpileModalOpen(false);
      setAutoFarmModalOpen(false);
      setOrderBoardOpen(false);
      setBoatDockOpen(false);
      setProductionTab(null);
      setAnimalBarnOpen(false);
      setSelectedSprinklerId(null);

      const snap = profileRef.current;
      const plot = snap?.plots.find((p) => p.plotId === plotId);
      if (!snap || !plot || activeToolRef.current === 'lantern' || busyRef.current) {
        setSelectedPlotId(plotId);
        return;
      }

      const stage = evaluatePlotState(
        { cropId: plot.cropId, plantedAtMs: plot.plantedAtMs, wateredAtMs: plot.wateredAtMs },
        Date.now() + serverClockOffsetRef.current,
        snap.rainstormBoost.windows,
      ).stage;

      if (stage === 'mature') {
        handleHarvestPlot(plotId);
        return;
      }
      if (stage === 'planted_dry') {
        handleWaterPlot(plotId);
        return;
      }
      if (stage === 'withered') {
        handleCompostPlot(plotId);
        return;
      }
      if (stage === 'empty') {
        const cropId = toolIdToCropId(activeToolRef.current);
        if (
          cropId &&
          snap.level >= CROP_CONFIGS[cropId].unlockLevel &&
          (snap.inventory[`seed:${cropId}`] ?? 0) >= 1
        ) {
          handlePlantPlot(plotId, cropId);
          return;
        }
      }

      setSelectedPlotId(plotId);
    },
    [handleCompostPlot, handleHarvestPlot, handlePlantPlot, handleWaterPlot],
  );

  const handleSprinklerClick = useCallback((sprinklerId: string) => {
    setFarmModalTab(null);
    setDevModalOpen(false);
    setSelectedPlotId(null);
    setWellModalOpen(false);
    setMarketModalOpen(false);
    setWoodpileModalOpen(false);
    setAutoFarmModalOpen(false);
    setOrderBoardOpen(false);
    setBoatDockOpen(false);
    setProductionTab(null);
    setAnimalBarnOpen(false);
    setSelectedSprinklerId(sprinklerId);
  }, []);

  const closeAllModals = useCallback(() => {
    setSelectedPlotId(null);
    setSelectedSprinklerId(null);
    setWellModalOpen(false);
    setRainBarrelModalOpen(false);
    setHomesteadHubOpen(false);
    setFarmModalTab(null);
    setDevModalOpen(false);
    setMarketModalOpen(false);
    setWoodpileModalOpen(false);
    setAutoFarmModalOpen(false);
    setOrderBoardOpen(false);
    setBoatDockOpen(false);
    setProductionTab(null);
    setAnimalBarnOpen(false);
  }, []);

  const handleWellClick = useCallback(() => {
    closeAllModals();
    setWellModalOpen(true);
  }, [closeAllModals]);

  const handleOpenRainBarrel = useCallback(() => {
    closeAllModals();
    setRainBarrelModalOpen(true);
    managerRef.current?.performFarmerAction('rain_barrel', 'water', true);
  }, [closeAllModals]);

  const handleOpenHomestead = useCallback(() => {
    closeAllModals();
    setHomesteadHubOpen(true);
    managerRef.current?.performFarmerAction('farmhouse', 'open', true);
  }, [closeAllModals]);

  const handleEditSelectPlacement = useCallback(
    (placementId: string | null) => {
      if (!placementId) {
        setSelectedEditId(null);
        return;
      }
      const found = draftPlacementsRef.current.find((p) => p.id === placementId);
      if (found && !found.movable) {
        showToast('This landmark cannot be moved');
        return;
      }
      setSelectedEditId(placementId);
    },
    [showToast],
  );

  const handleEditMovePlacement = useCallback(
    (placementId: string, gridX: number, gridZ: number) => {
      if (placementId === PENDING_SPRINKLER_ID) {
        const snap = profileRef.current;
        if (!snap) return;
        const initWater = pendingSprinklerWaterRef.current;
        void runAction(async () => {
          const res = await apiClient.buySprinkler(snap.id, gridX, gridZ, initWater);
          pendingSprinklerWaterRef.current = 0;
          applySnapshot(res.profile);
          setDraftPlacements(res.profile.placements.map((p) => ({ ...p })));
          setSelectedEditId(null);
          showToast(
            initWater > 0
              ? `Bought & placed Sprinkler (-${res.costBucks} B, -${initWater} W)!`
              : `Bought & placed Sprinkler (-${res.costBucks} B)!`,
          );
        });
        return;
      }
      if (placementId === PENDING_PLOT_ID) {
        const snap = profileRef.current;
        if (!snap) return;
        void runAction(async () => {
          const res = await apiClient.buyPlot(snap.id, gridX, gridZ);
          applySnapshot(res.profile);
          setDraftPlacements(res.profile.placements.map((p) => ({ ...p })));
          setSelectedEditId(null);
          showToast(`Bought & placed new plot (-${res.costBucks} B)!`);
        });
        return;
      }
      setDraftPlacements((prev) =>
        prev.map((p) => (p.id === placementId ? { ...p, gridX, gridZ } : p)),
      );
    },
    [applySnapshot, runAction, showToast],
  );

  const handleForestTreeClick = useCallback(
    (treeId: string) => {
      const snap = profileRef.current;
      if (!snap) return;
      if (choppingTasksRef.current.some((t) => t.treeId === treeId)) {
        showToast('Already chopping this tree!');
        return;
      }
      const totalMs = 3_000;
      const now = Date.now();
      setChopNowMs(now);
      setChoppingTasks((prev) => [...prev, { treeId, endsAtMs: now + totalMs, totalMs }]);
      showToast('Chopping tree... (3s)');
    },
    [showToast],
  );

  // Parallel 1-minute tree chopping timers
  useEffect(() => {
    if (choppingTasks.length === 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setChopNowMs(now);
      const current = choppingTasksRef.current;
      const finished = current.filter((t) => now >= t.endsAtMs);
      if (finished.length === 0) return;

      const finishedIds = new Set(finished.map((t) => t.treeId));
      setChoppingTasks((prev) => prev.filter((t) => !finishedIds.has(t.treeId)));

      const snap = profileRef.current;
      for (const task of finished) {
        if (!snap) {
          managerRef.current?.releaseFarmerAction(task.treeId);
          continue;
        }
        void runAction(async () => {
          const res = await apiClient.chopTree(snap.id, task.treeId);
          applySnapshot(res.profile);
          audioRef.current?.playChop();
          pushFloatingReward(`+${res.woodGained} Wood`, 'wood', 30, 42);
          pushFloatingReward(`+8 XP`, 'xp', 36, 48);
          managerRef.current?.releaseFarmerAction(task.treeId);
          showToast(`Chopped +${res.woodGained} Wood! (+8 XP, respawns in 15m)`);
        });
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [applySnapshot, choppingTasks.length, runAction, showToast]);

  // Release farmer back to random patrol once all task windows & chopping are closed
  useEffect(() => {
    if (
      !selectedPlotId &&
      !wellModalOpen &&
      !rainBarrelModalOpen &&
      !homesteadHubOpen &&
      !marketModalOpen &&
      !woodpileModalOpen &&
      !orderBoardOpen &&
      !boatDockOpen &&
      !productionTab &&
      !animalBarnOpen &&
      !farmModalTab &&
      choppingTasks.length === 0
    ) {
      managerRef.current?.releaseFarmerAction();
    }
  }, [
    animalBarnOpen,
    boatDockOpen,
    choppingTasks.length,
    farmModalTab,
    marketModalOpen,
    orderBoardOpen,
    productionTab,
    selectedPlotId,
    wellModalOpen,
    rainBarrelModalOpen,
    homesteadHubOpen,
    woodpileModalOpen,
  ]);

  const handleOpenProduction = useCallback(
    (tab: ProductionHubTab = 'stations') => {
      closeAllModals();
      setProductionTab(tab);
      if (tab === 'quarry') {
        managerRef.current?.performFarmerAction('quarry', 'chop', true);
      } else if (tab === 'forge') {
        managerRef.current?.performFarmerAction('forge', 'repair', true);
      } else {
        managerRef.current?.performFarmerAction('windmill', 'open', true);
      }
    },
    [closeAllModals],
  );
  const handleOpenAnimals = useCallback(() => {
    closeAllModals();
    setAnimalBarnOpen(true);
    managerRef.current?.performFarmerAction('brokenBarn', 'open', true);
  }, [closeAllModals]);

  const handleOpenBarn = useCallback(() => {
    closeAllModals();
    setFarmModalTab('barn');
    managerRef.current?.performFarmerAction('brokenBarn', 'open', true);
  }, [closeAllModals]);
  const handleOpenFarmTab = useCallback(
    (tab: FarmModalTab) => {
      closeAllModals();
      setFarmModalTab(tab);
    },
    [closeAllModals],
  );
  const handleOpenShed = useCallback(() => {
    handleOpenFarmTab('shed');
    managerRef.current?.performFarmerAction('shed', 'open', true);
  }, [handleOpenFarmTab]);
  const handleOpenMarket = useCallback(() => {
    closeAllModals();
    setMarketModalOpen(true);
    managerRef.current?.performFarmerAction('market', 'market', true);
  }, [closeAllModals]);
  const handleOpenWoodpile = useCallback(() => {
    closeAllModals();
    setWoodpileModalOpen(true);
    managerRef.current?.performFarmerAction('woodpile', 'open', true);
  }, [closeAllModals]);
  const handleOpenOrderBoard = useCallback((target: 'orderBoard' | 'deliveryTruck' = 'orderBoard') => {
    setSelectedPlotId(null);
    setWellModalOpen(false);
    setFarmModalTab(null);
    setDevModalOpen(false);
    setMarketModalOpen(false);
    setWoodpileModalOpen(false);
    setAutoFarmModalOpen(false);
    setBoatDockOpen(false);
    setProductionTab(null);
    setAnimalBarnOpen(false);
    setOrderBoardOpen(true);
    managerRef.current?.performFarmerAction(target, 'open', true);
  }, []);
  const handleOpenBoatDock = useCallback(() => {
    setSelectedPlotId(null);
    setWellModalOpen(false);
    setFarmModalTab(null);
    setDevModalOpen(false);
    setMarketModalOpen(false);
    setWoodpileModalOpen(false);
    setAutoFarmModalOpen(false);
    setOrderBoardOpen(false);
    setProductionTab(null);
    setAnimalBarnOpen(false);
    setBoatDockOpen(true);
    managerRef.current?.performFarmerAction('cargoBoat', 'open', true);
  }, []);

  const handleConvertCropToSeeds = useCallback(
    (cropId: CropId, batches: number) => {
      const snap = profileRef.current;
      if (!snap) return;
      void runAction(async () => {
        const res = await apiClient.convertCropToSeeds(snap.id, cropId, batches);
        applySnapshot(res.profile);
        managerRef.current?.performFarmerAction('shed', 'open', true);
        showToast(
          `Converted ${res.cropsConsumed} ${CROP_CONFIGS[cropId].name} → +${res.seedsProduced} Seeds!`,
        );
      });
    },
    [applySnapshot, runAction, showToast],
  );

  const handlePresetChanged = useCallback((preset: CameraPresetId) => {
    setActivePreset(preset);
    activePresetRef.current = preset;
    saveUiSettings(
      { filters: filtersRef.current, preset, lockToDay: lockToDayRef.current },
      typeof window !== 'undefined' ? window.innerWidth : 1280,
    );
  }, []);

  // Three.js scene mount & disposal
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const loaded = loadUiSettings(window.innerWidth);
    setFilters(loaded.filters);
    filtersRef.current = loaded.filters;
    setActivePreset(loaded.preset);
    activePresetRef.current = loaded.preset;

    const manager = new ValleySceneManager(host, loaded.filters, {
      onReady: () => {
        window.setTimeout(() => {
          setSceneReady(true);
          if (profileRef.current) {
            syncWorldToSnapshot(profileRef.current);
          }
        }, 250);
      },
      onToast: showToast,
      onStarterPlotClick: handleStarterPlotClick,
      onWellClick: handleWellClick,
      onRainBarrelClick: handleOpenRainBarrel,
      onFarmhouseClick: handleOpenHomestead,
      onWindmillClick: () => handleOpenProduction('stations'),
      onQuarryClick: () => handleOpenProduction('quarry'),
      onForgeClick: () => handleOpenProduction('forge'),
      onForestTreeClick: handleForestTreeClick,
      onBarnClick: handleOpenBarn,
      onShedClick: handleOpenShed,
      onWoodpileClick: handleOpenWoodpile,
      onMarketClick: handleOpenMarket,
      onOrderBoardClick: () => handleOpenOrderBoard('orderBoard'),
      onDeliveryTruckClick: () => handleOpenOrderBoard('deliveryTruck'),
      onCargoBoatClick: handleOpenBoatDock,
      onVisitorsClick: () => setVisitorsModalOpen(true),
      onSprinklerClick: handleSprinklerClick,
      onEditSelectPlacement: handleEditSelectPlacement,
      onEditMovePlacement: handleEditMovePlacement,
      onHoverEmptyPlot: setHoverEmptyPlot,
      onLockedZoneClick: setSelectedLockedZone,
      onPresetChanged: handlePresetChanged,
      onPerfStats: setPerfStats,
    });
    if (loaded.preset !== 'overview') {
      manager.goToPreset(loaded.preset);
    }
    managerRef.current = manager;

    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      manager.dispose();
      managerRef.current = null;
    };
  }, [
    handleEditMovePlacement,
    handleEditSelectPlacement,
    handleForestTreeClick,
    handleOpenBarn,
    handleOpenBoatDock,
    handleOpenHomestead,
    handleOpenMarket,
    handleOpenOrderBoard,
    handleOpenProduction,
    handleOpenRainBarrel,
    handleOpenShed,
    handleOpenWoodpile,
    handlePresetChanged,
    handleSprinklerClick,
    handleStarterPlotClick,
    handleWellClick,
    showToast,
    syncWorldToSnapshot,
  ]);

  // Re-sync 3D world whenever profile loads after scene is ready
  useEffect(() => {
    if (sceneReady && profile && !editMode) {
      syncWorldToSnapshot(profile);
    }
  }, [editMode, profile, sceneReady, syncWorldToSnapshot]);

  // Keep 3D Edit Mode grid, selection box, and placements synced
  useEffect(() => {
    const mgr = managerRef.current;
    if (!mgr || !profile) return;
    if (editMode) {
      mgr.setEditMode(true, draftPlacements, profile.unlockedZones, selectedEditId);
    } else {
      mgr.setEditMode(false, profile.placements, profile.unlockedZones, null);
    }
  }, [draftPlacements, editMode, profile, selectedEditId]);

  const hasEditChanges = useMemo(() => {
    if (!profile || !editMode) return false;
    return draftPlacements.some((d) => {
      if (d.id === PENDING_PLOT_ID || d.id === PENDING_SPRINKLER_ID) return false;
      const orig = profile.placements.find((o) => o.id === d.id);
      return !orig || orig.gridX !== d.gridX || orig.gridZ !== d.gridZ || orig.rotation !== d.rotation;
    });
  }, [draftPlacements, editMode, profile]);

  const handleSaveLayout = useCallback(() => {
    const snap = profileRef.current;
    if (!snap) return;
    void runAction(async () => {
      const updates = draftPlacements
        .filter((p) => p.movable && p.id !== PENDING_PLOT_ID && p.id !== PENDING_SPRINKLER_ID)
        .map((p) => ({
          id: p.id,
          gridX: p.gridX,
          gridZ: p.gridZ,
          rotation: p.rotation,
        }));
      const res = await apiClient.saveLayout(snap.id, updates);
      setEditMode(false);
      setEditCloseWarningOpen(false);
      setSelectedEditId(null);
      applySnapshot(res.profile);
      showToast('Saved farm layout to SQLite!');
    });
  }, [applySnapshot, draftPlacements, runAction, showToast]);

  const handleDiscardEditMode = useCallback(() => {
    const snap = profileRef.current;
    setEditMode(false);
    setEditCloseWarningOpen(false);
    setSelectedEditId(null);
    if (snap) {
      setDraftPlacements(snap.placements);
    }
    showToast('Discarded Edit Mode changes');
  }, [showToast]);

  const handleRequestCloseEditMode = useCallback(() => {
    if (hasEditChanges) {
      setEditCloseWarningOpen(true);
      return;
    }
    const snap = profileRef.current;
    setEditMode(false);
    setEditCloseWarningOpen(false);
    setSelectedEditId(null);
    if (snap) {
      setDraftPlacements(snap.placements);
    }
  }, [hasEditChanges]);

  const handleToggleEditMode = () => {
    if (!profile) return;
    if (editMode) {
      handleRequestCloseEditMode();
      return;
    }
    setFarmModalTab(null);
    setDevModalOpen(false);
    setSelectedPlotId(null);
    setWellModalOpen(false);
    setEditCloseWarningOpen(false);
    setDraftPlacements(profile.placements.map((p) => ({ ...p })));
    setSelectedEditId(null);
    setEditMode(true);
    showToast('Edit Mode ON: Click a plot or shed to pick it up');
  };

  const handleRotateSelected = useCallback(() => {
    if (!selectedEditId) return;
    setDraftPlacements((prev) => {
      const target = prev.find((p) => p.id === selectedEditId);
      if (!target) return prev;
      const nextRot = ((target.rotation + 90) % 360) as GridRotation;
      const rotated: PlacementRecord = { ...target, rotation: nextRot };
      const overlaps = prev.some(
        (other) => other.id !== rotated.id && footprintsOverlap(rotated, other),
      );
      if (overlaps) {
        showToast('Cannot rotate here — overlaps neighbor');
        return prev;
      }
      return prev.map((p) => (p.id === selectedEditId ? rotated : p));
    });
  }, [selectedEditId, showToast]);

  useEffect(() => {
    if (!editMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r') {
        handleRotateSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, handleRotateSelected]);

  // S9.4 Accessibility keyboard shortcuts: 1-9 (Hotbar), E (Edit Mode), Esc (Close active modal/Edit Mode)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (titleScreenOpen) {
          setTitleScreenOpen(false);
          return;
        }
        if (vaultModalOpen) {
          setVaultModalOpen(false);
          return;
        }
        if (fishingModalOpen) {
          setFishingModalOpen(false);
          return;
        }
        if (visitorsModalOpen) {
          setVisitorsModalOpen(false);
          return;
        }
        if (homesteadHubOpen) {
          setHomesteadHubOpen(false);
          return;
        }
        if (wellModalOpen) {
          setWellModalOpen(false);
          return;
        }
        if (rainBarrelModalOpen) {
          setRainBarrelModalOpen(false);
          return;
        }
        if (farmModalTab) {
          setFarmModalTab(null);
          return;
        }
        if (marketModalOpen) {
          setMarketModalOpen(false);
          return;
        }
        if (woodpileModalOpen) {
          setWoodpileModalOpen(false);
          return;
        }
        if (autoFarmModalOpen) {
          setAutoFarmModalOpen(false);
          return;
        }
        if (orderBoardOpen) {
          setOrderBoardOpen(false);
          return;
        }
        if (boatDockOpen) {
          setBoatDockOpen(false);
          return;
        }
        if (productionTab) {
          setProductionTab(null);
          return;
        }
        if (animalBarnOpen) {
          setAnimalBarnOpen(false);
          return;
        }
        if (selectedPlotId) {
          setSelectedPlotId(null);
          return;
        }
        if (devModalOpen) {
          setDevModalOpen(false);
          return;
        }
        if (editMode) {
          handleRequestCloseEditMode();
        }
        return;
      }

      const anyModalOpen =
        titleScreenOpen ||
        vaultModalOpen ||
        fishingModalOpen ||
        visitorsModalOpen ||
        homesteadHubOpen ||
        wellModalOpen ||
        rainBarrelModalOpen ||
        Boolean(farmModalTab) ||
        marketModalOpen ||
        woodpileModalOpen ||
        autoFarmModalOpen ||
        orderBoardOpen ||
        boatDockOpen ||
        Boolean(productionTab) ||
        animalBarnOpen ||
        devModalOpen;
      if (anyModalOpen) return;

      if (e.key === 'e' || e.key === 'E') {
        handleToggleEditMode();
        return;
      }

      if (/^[1-9]$/.test(e.key) && profile) {
        const idx = Number(e.key) - 1;
        const entries = buildHotbarShortcutEntries(profile.level, profile.inventory);
        const picked = entries[idx];
        if (!picked) return;
        if (picked.id === 'shed_inspect') {
          handleOpenShed();
        } else {
          setActiveTool(picked.id);
          showToast(`Equipped (${e.key}): ${picked.label}`);
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  });

  const selectedEditPlacement = useMemo(
    () => draftPlacements.find((p) => p.id === selectedEditId) ?? null,
    [draftPlacements, selectedEditId],
  );

  const [liveTickMs, setLiveTickMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setLiveTickMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { readyPlotCount, dryPlotCount } = useMemo(() => {
    if (!profile) return { readyPlotCount: 0, dryPlotCount: 0 };
    const nowServerMs = liveTickMs + serverClockOffsetRef.current;
    let ready = 0;
    let dry = 0;
    for (const p of profile.plots) {
      const stage = evaluatePlotState(
        { cropId: p.cropId, plantedAtMs: p.plantedAtMs, wateredAtMs: p.wateredAtMs },
        nowServerMs,
        profile.rainstormBoost.windows,
      ).stage;
      if (stage === 'mature') ready++;
      else if (stage === 'planted_dry') dry++;
    }
    return { readyPlotCount: ready, dryPlotCount: dry };
  }, [liveTickMs, profile]);

  const isServerRainstormActive = Boolean(
    profile?.rainstormBoost?.active &&
      (profile.rainstormBoost.endsAtMs ?? 0) > liveTickMs + serverClockOffsetRef.current,
  );
  const effectiveRainstorm = rainstorm || isServerRainstormActive;

  useEffect(() => {
    managerRef.current?.setTimeOfDay(timeOfDay, effectiveRainstorm);
  }, [timeOfDay, effectiveRainstorm]);

  const handleBatchHarvest = useCallback(() => {
    const snap = profileRef.current;
    if (!snap || busyRef.current) return;
    const nowServerMs = Date.now() + serverClockOffsetRef.current;
    const actions: PlotBatchAction[] = snap.plots
      .filter(
        (p) =>
          evaluatePlotState(
            { cropId: p.cropId, plantedAtMs: p.plantedAtMs, wateredAtMs: p.wateredAtMs },
            nowServerMs,
            snap.rainstormBoost.windows,
          ).stage === 'mature',
      )
      .map((p) => ({ action: 'harvest', plotId: p.plotId }));
    if (actions.length === 0) return;

    void runAction(async () => {
      const res = await apiClient.runPlotBatch(snap.id, actions);
      applySnapshot(res.profile);
      const okItems = res.results.filter((r) => r.ok);
      const failedItems = res.results.filter((r) => !r.ok);
      if (okItems.length > 0) {
        let totalQty = 0;
        let totalXp = 0;
        let goldenBucks = 0;
        for (const item of okItems) {
          if (item.harvested) {
            totalQty += item.harvested.quantity;
            totalXp += item.harvested.xpGained;
            if (item.harvested.goldenHarvest) {
              goldenBucks += item.harvested.bonusBucks;
            }
          }
        }
        if (goldenBucks > 0) {
          audioRef.current?.playGoldenHarvest();
          pushFloatingReward(`✨ GOLDEN HARVEST! +${goldenBucks} B`, 'golden', 50, 36);
        } else {
          audioRef.current?.playHarvest();
        }
        pushFloatingReward(`+${totalQty} Crops`, 'crop', 44, 46);
        pushFloatingReward(`+${totalXp} XP`, 'xp', 56, 42);
        managerRef.current?.performFarmerAction(okItems[okItems.length - 1].plotId, 'harvest', true);
        const partialNote =
          failedItems.length > 0
            ? ` (${failedItems.length} skipped: ${failedItems[0].message ?? failedItems[0].errorCode})`
            : '';
        showToast(`Harvested ${okItems.length} plots (+${totalQty} crops, +${totalXp} XP)!${partialNote}`);
      } else if (failedItems.length > 0) {
        audioRef.current?.playError();
        const friendly = formatDomainError(
          failedItems[0].errorCode,
          failedItems[0].message ?? 'Could not harvest plots',
        );
        showToast(friendly.message, friendly.action);
      }
    });
  }, [applySnapshot, pushFloatingReward, runAction, showToast]);

  const handleBatchWater = useCallback(() => {
    const snap = profileRef.current;
    if (!snap || busyRef.current) return;
    const nowServerMs = Date.now() + serverClockOffsetRef.current;
    const actions: PlotBatchAction[] = snap.plots
      .filter(
        (p) =>
          evaluatePlotState(
            { cropId: p.cropId, plantedAtMs: p.plantedAtMs, wateredAtMs: p.wateredAtMs },
            nowServerMs,
            snap.rainstormBoost.windows,
          ).stage === 'planted_dry',
      )
      .map((p) => ({ action: 'water', plotId: p.plotId }));
    if (actions.length === 0) return;

    void runAction(async () => {
      const res = await apiClient.runPlotBatch(snap.id, actions);
      applySnapshot(res.profile);
      const okItems = res.results.filter((r) => r.ok);
      const failedItems = res.results.filter((r) => !r.ok);
      if (okItems.length > 0) {
        audioRef.current?.playWater();
        managerRef.current?.performFarmerAction(okItems[okItems.length - 1].plotId, 'water', true);
        const partialNote =
          failedItems.length > 0
            ? ` (${failedItems.length} skipped: ${failedItems[0].message ?? failedItems[0].errorCode})`
            : '';
        showToast(`Watered ${okItems.length} plots!${partialNote}`);
      } else if (failedItems.length > 0) {
        audioRef.current?.playError();
        const friendly = formatDomainError(
          failedItems[0].errorCode,
          failedItems[0].message ?? 'Could not water plots',
        );
        showToast(friendly.message, friendly.action);
      }
    });
  }, [applySnapshot, runAction, showToast]);

  const getPlotMarkers = useCallback(
    (plots: ProfileSnapshot['plots'], nowMs: number) =>
      managerRef.current?.getPlotScreenMarkers(plots, nowMs) ?? [],
    [],
  );

  const getServerNowMs = useCallback(
    () => Date.now() + serverClockOffsetRef.current,
    [],
  );

  const selectedPlot = useMemo(
    () => (profile && selectedPlotId ? profile.plots.find((p) => p.plotId === selectedPlotId) ?? null : null),
    [profile, selectedPlotId],
  );

  const selectedSprinkler = useMemo(
    () =>
      profile && selectedSprinklerId
        ? profile.sprinklers.find((s) => s.sprinklerId === selectedSprinklerId) ?? null
        : null,
    [profile, selectedSprinklerId],
  );

  const nextPlotCost = useMemo(
    () => (profile ? getDirtPlotCostBucks(profile.plots.length) : 50),
    [profile],
  );

  const handleBuyPlot = useCallback(
    (preferredGridX?: number, preferredGridZ?: number) => {
      const snap = profileRef.current;
      if (!snap || busy) return;
      const cost = getDirtPlotCostBucks(snap.plots.length);
      if (snap.farmBucks < cost) {
        showToast(`Need ${cost} Farm Bucks to buy a new plot`);
        return;
      }

      const basePlacements = editMode
        ? draftPlacementsRef.current.filter((p) => p.id !== PENDING_PLOT_ID)
        : snap.placements;

      const makeCandidate = (gx: number, gz: number): PlacementRecord | null => {
        const cand: PlacementRecord = {
          id: PENDING_PLOT_ID,
          kind: 'dirt_plot',
          gridX: gx,
          gridZ: gz,
          footprintW: 2,
          footprintD: 2,
          rotation: 0,
          movable: true,
        };
        const zone = snap.unlockedZones
          .map((zid) => FARM_ZONES[zid])
          .find((z) => z && isPlacementInsideZone(cand, z));
        if (!zone) return null;
        if (basePlacements.some((other) => footprintsOverlap(cand, other))) return null;
        return { ...cand, zoneId: zone.id };
      };

      let pending: PlacementRecord | null = null;
      if (preferredGridX !== undefined && preferredGridZ !== undefined) {
        pending = makeCandidate(preferredGridX, preferredGridZ);
      }
      if (!pending) {
        outer: for (const zid of snap.unlockedZones) {
          const z = FARM_ZONES[zid];
          if (!z) continue;
          for (let gz = z.minZ; gz <= z.maxZ - 1; gz++) {
            for (let gx = z.minX; gx <= z.maxX - 1; gx++) {
              const found = makeCandidate(gx, gz);
              if (found) {
                pending = found;
                break outer;
              }
            }
          }
        }
      }

      if (!pending) {
        showToast('No empty 2×2 plot space available in unlocked zones');
        return;
      }

      setHoverEmptyPlot(null);
      setFarmModalTab(null);
      setDevModalOpen(false);
      setSelectedPlotId(null);
      setWellModalOpen(false);
      setMarketModalOpen(false);
      setWoodpileModalOpen(false);
      setDraftPlacements([...basePlacements.map((p) => ({ ...p })), pending]);
      setSelectedEditId(PENDING_PLOT_ID);
      setEditMode(true);
      if (preferredGridX === undefined || preferredGridZ === undefined) {
        setActivePreset('plots');
        managerRef.current?.goToPreset('plots');
      }
      showToast(`New plot in hand (${cost} B) — click a green tile to place & buy!`);
    },
    [busy, editMode, showToast],
  );

  const handleBuySprinkler = useCallback(
    (initialWater: number) => {
      const snap = profileRef.current;
      if (!snap || busy) return;
      const cost = SPRINKLER_CONFIG.costBucks;
      if (snap.farmBucks < cost) {
        showToast(`Need ${cost} Farm Bucks to buy a Sprinkler`);
        return;
      }
      if (initialWater > snap.water + 1e-9) {
        showToast(`Need ${initialWater} Water to pre-fill sprinkler`);
        return;
      }

      const basePlacements = editMode
        ? draftPlacementsRef.current.filter(
            (p) => p.id !== PENDING_PLOT_ID && p.id !== PENDING_SPRINKLER_ID,
          )
        : snap.placements;

      let pending: PlacementRecord | null = null;
      outer: for (const zid of snap.unlockedZones) {
        const z = FARM_ZONES[zid];
        if (!z) continue;
        for (let gz = z.minZ; gz <= z.maxZ; gz++) {
          for (let gx = z.minX; gx <= z.maxX; gx++) {
            const cand: PlacementRecord = {
              id: PENDING_SPRINKLER_ID,
              kind: 'sprinkler',
              gridX: gx,
              gridZ: gz,
              footprintW: SPRINKLER_CONFIG.footprintW,
              footprintD: SPRINKLER_CONFIG.footprintD,
              rotation: 0,
              zoneId: zid,
              movable: true,
            };
            if (
              isPlacementInsideZone(cand, z) &&
              !basePlacements.some((o) => footprintsOverlap(cand, o))
            ) {
              pending = cand;
              break outer;
            }
          }
        }
      }

      if (!pending) {
        showToast('No empty 1×1 space available in unlocked zones');
        return;
      }

      pendingSprinklerWaterRef.current = Math.max(0, initialWater);
      setHoverEmptyPlot(null);
      setFarmModalTab(null);
      setDevModalOpen(false);
      setSelectedPlotId(null);
      setSelectedSprinklerId(null);
      setWellModalOpen(false);
      setMarketModalOpen(false);
      setWoodpileModalOpen(false);
      setAutoFarmModalOpen(false);
      setDraftPlacements([...basePlacements.map((p) => ({ ...p })), pending]);
      setSelectedEditId(PENDING_SPRINKLER_ID);
      setEditMode(true);
      setActivePreset('plots');
      managerRef.current?.goToPreset('plots');
      showToast(`Sprinkler in hand (${cost} B) — blue tiles show watered area!`);
    },
    [busy, editMode, showToast],
  );

  const handleToggleFilter = (key: keyof VisualFilterSettings) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      filtersRef.current = next;
      managerRef.current?.setFilterSettings(next);
      saveUiSettings(
        { filters: next, preset: activePresetRef.current, lockToDay: lockToDayRef.current },
        typeof window !== 'undefined' ? window.innerWidth : 1280,
      );
      return next;
    });
  };

  const handleChangeTimeOfDay = (mode: TimeOfDay) => {
    manualTimeOverrideRef.current = true;
    if (lockToDay && mode !== 'day') {
      setLockToDay(false);
      saveUiSettings(
        { filters: filtersRef.current, preset: activePresetRef.current, lockToDay: false },
        typeof window !== 'undefined' ? window.innerWidth : 1280,
      );
    }
    setTimeOfDay(mode);
    managerRef.current?.setTimeOfDay(mode, rainstorm);
  };

  const handleToggleLockToDay = () => {
    setLockToDay((prev) => {
      const next = !prev;
      manualTimeOverrideRef.current = false;
      const targetPhase = next ? 'day' : getLocalClockTimeOfDay();
      setTimeOfDay(targetPhase);
      saveUiSettings(
        { filters: filtersRef.current, preset: activePresetRef.current, lockToDay: next },
        typeof window !== 'undefined' ? window.innerWidth : 1280,
      );
      showToast(next ? 'Locked ambiance to Daytime' : 'Following local real-time Day/Night clock');
      return next;
    });
  };

  const handleToggleRainstorm = () => {
    setRainstorm((prev) => {
      const next = !prev;
      managerRef.current?.setTimeOfDay(timeOfDay, next);
      showToast(next ? 'Rainstorm Preview ON (20× growth speed only)' : 'Rainstorm Preview OFF');
      return next;
    });
  };

  const handleTogglePlay = () => {
    setIsPlaying((prev) => {
      const next = !prev;
      managerRef.current?.setPlaying(next);
      return next;
    });
  };

  const handleSelectPreset = (preset: CameraPresetId) => {
    setActivePreset(preset);
    activePresetRef.current = preset;
    managerRef.current?.goToPreset(preset);
    saveUiSettings(
      { filters: filtersRef.current, preset, lockToDay: lockToDayRef.current },
      typeof window !== 'undefined' ? window.innerWidth : 1280,
    );
  };

  const handleFocusQuestTarget = useCallback(
    (target: QuestFocusTarget) => {
      switch (target) {
        case 'plots':
          setActivePreset('plots');
          managerRef.current?.goToPreset('plots');
          break;
        case 'forest':
          setActivePreset('forest');
          managerRef.current?.goToPreset('forest');
          break;
        case 'market':
          handleOpenMarket();
          break;
        case 'rain_barrel':
          handleOpenRainBarrel();
          break;
        case 'orders':
          handleOpenOrderBoard('orderBoard');
          break;
        case 'well':
          handleWellClick();
          break;
        case 'shed':
          handleOpenFarmTab('shop');
          break;
        case 'barn':
          handleOpenBarn();
          break;
        case 'boat':
          handleOpenBoatDock();
          break;
      }
    },
    [
      handleOpenBarn,
      handleOpenBoatDock,
      handleOpenFarmTab,
      handleOpenMarket,
      handleOpenOrderBoard,
      handleOpenRainBarrel,
      handleWellClick,
    ],
  );

  const handleClaimQuest = useCallback(
    (quest: QuestProgressSnapshot) => {
      const snap = profileRef.current;
      if (!snap || busyRef.current) return;
      void runAction(async () => {
        const res = await apiClient.claimQuest(snap.id, quest.questId, quest.periodKey);
        applySnapshot(res.profile);
        audioRef.current?.playOrderComplete();
        if (res.reward.bucks > 0) {
          pushFloatingReward(`+${res.reward.bucks} B`, 'bucks', 48, 42);
        }
        if (res.reward.xp > 0) {
          pushFloatingReward(`+${res.reward.xp} XP`, 'xp', 56, 38);
        }
        if (res.reward.freeWater > 0) {
          pushFloatingReward(`+${res.reward.freeWater.toFixed(1)} W`, 'water', 40, 44);
        }
        showToast(`Claimed "${quest.title}" (+${res.reward.bucks} B)!`);
      });
    },
    [applySnapshot, pushFloatingReward, runAction, showToast],
  );

  const handleSkipTutorial = useCallback(() => {
    const snap = profileRef.current;
    if (!snap || busyRef.current) return;
    void runAction(async () => {
      const res = await apiClient.skipTutorial(snap.id);
      applySnapshot(res.profile);
      showToast('Guided tutorial hidden (quests still available in Quests)');
    });
  }, [applySnapshot, runAction, showToast]);

  const handleToastAction = useCallback(
    (kind: ToastActionKind) => {
      setToast(null);
      switch (kind) {
        case 'openWell':
          handleWellClick();
          break;
        case 'openMarket':
          handleOpenMarket();
          break;
        case 'openShed':
          handleOpenShed();
          break;
        case 'openBuild':
          handleOpenFarmTab('shop');
          break;
        case 'openWoodpile':
          handleOpenWoodpile();
          break;
      }
    },
    [handleOpenFarmTab, handleOpenMarket, handleOpenShed, handleOpenWoodpile, handleWellClick],
  );

  const handleSelectTool = (tool: HotbarToolId, label: string) => {
    setActiveTool(tool);
    showToast(`Equipped: ${label}`);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#141926]">
      <DesktopTopAdSlot />

      <div className="flex-1 min-h-0 flex lg:gap-5 lg:p-5">
        {/* Game Viewport Container: ALL HUD & Modal overlays live strictly inside this box */}
        <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden lg:rounded-xl lg:border-2 lg:border-[#3d210f]">
          <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />
          {profile && (
            <WorldStatusOverlay
              plots={profile.plots}
              enabled={
                sceneReady &&
                filters.hud &&
                !editMode &&
                !selectedPlotId &&
                !wellModalOpen &&
                !rainBarrelModalOpen &&
                !homesteadHubOpen &&
                !marketModalOpen &&
                !woodpileModalOpen &&
                !autoFarmModalOpen &&
                !orderBoardOpen &&
                !boatDockOpen &&
                !farmModalTab &&
                !devModalOpen
              }
              getMarkers={getPlotMarkers}
              getServerNowMs={getServerNowMs}
              onClickPlot={handleStarterPlotClick}
            />
          )}
          <FloatingRewardsLayer items={floatingRewards} />
          <FpsCounter stats={perfStats} />

          {(!sceneReady || !profile) && (
            <div className="absolute inset-0 z-50 bg-[#18120e] flex flex-col items-center justify-center gap-3 px-4 text-center">
              <div className="pixel-font text-[#ffe3a3] text-sm sm:text-base tracking-wider">
                LOADING VALLEYYIELD PROFILE...
              </div>
              <div className="w-[220px] h-3 bg-[#24150d] border-2 border-[#8a562c] rounded-md overflow-hidden">
                <div className="loader-fill" />
              </div>
              <div className="text-xs text-[#bfa482]">
                Syncing SQLite state, homestead plots &amp; 2.5D sticker farmer
              </div>
            </div>
          )}

          {toast && (
            <div
              data-testid="game-toast"
              className="pixel-font pointer-events-auto absolute bottom-20 sm:bottom-24 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-lg bg-[#291910]/95 border-2 border-[#e0a24a] text-[#ffebc2] text-[10px] sm:text-xs shadow-xl flex items-center justify-center gap-2 max-w-[92%] text-center"
            >
              <span>{toast.message}</span>
              {toast.action && (
                <button
                  type="button"
                  data-testid="game-toast-action"
                  onClick={() => handleToastAction(toast.action!.kind)}
                  className="zone-chip active px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          )}

          {profile &&
            !editMode &&
            selectedLockedZone &&
            !profile.unlockedZones.includes(selectedLockedZone.zoneId) &&
            !selectedPlotId &&
            !wellModalOpen &&
            !farmModalTab &&
            !marketModalOpen &&
            !woodpileModalOpen &&
            !devModalOpen && (() => {
              const zone = FARM_ZONES[selectedLockedZone.zoneId];
              const canUnlock =
                profile.level >= zone.unlockLevel &&
                profile.farmBucks >= zone.unlockBucks &&
                profile.wood >= zone.unlockWood;
              return (
                <div
                  data-testid="unlock-zone-popup"
                  className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${selectedLockedZone.screenX}px`,
                    top: `${selectedLockedZone.screenY}px`,
                  }}
                >
                  <button
                    type="button"
                    data-testid="unlock-zone-btn"
                    disabled={busy}
                    onClick={() => {
                      void runAction(async () => {
                        const res = await apiClient.unlockZone(profile.id, zone.id);
                        setSelectedLockedZone(null);
                        applySnapshot(res.profile);
                        managerRef.current?.focusZoneReveal(zone.id);
                        audioRef.current?.playLevelUp();
                        showToast(`Unlocked ${zone.label} — ${zone.specialty}!`);
                      });
                    }}
                    className="wood-panel px-2.5 py-1.5 flex items-center gap-1.5 shadow-xl hover:brightness-110 active:scale-95 transition-transform cursor-pointer border-2 border-[#ffd54f]"
                  >
                    <span className="pixel-font text-[10px] sm:text-[11px] font-bold text-[#3d210f]">
                      🔓 Buy {zone.label}
                    </span>
                    <span
                      className={`pixel-font text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                        canUnlock
                          ? 'bg-[#2f7d22] text-[#f2ffe8]'
                          : 'bg-[#8c1d18] text-[#ffe4e0]'
                      }`}
                    >
                      LV {zone.unlockLevel} • {zone.unlockBucks} B • {zone.unlockWood} 🪵
                    </span>
                  </button>
                </div>
              );
            })()}

          {profile &&
            editMode &&
            !selectedEditId &&
            hoverEmptyPlot &&
            !selectedPlotId &&
            !wellModalOpen &&
            !farmModalTab &&
            !marketModalOpen &&
            !woodpileModalOpen &&
            !devModalOpen && (
              <div
                data-testid="buy-plot-hover-container"
                className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${hoverEmptyPlot.screenX}px`,
                  top: `${hoverEmptyPlot.screenY}px`,
                }}
              >
                <button
                  type="button"
                  data-testid="buy-plot-hover-btn"
                  disabled={busy}
                  onClick={() => handleBuyPlot(hoverEmptyPlot.gridX, hoverEmptyPlot.gridZ)}
                  className="wood-panel px-2.5 py-1.5 flex items-center gap-1.5 shadow-xl hover:brightness-110 active:scale-95 transition-transform cursor-pointer border-2 border-[#ffd54f]"
                >
                  <span className="pixel-font text-[10px] sm:text-[11px] font-bold text-[#3d210f]">
                    🌱 Buy Plot
                  </span>
                  <span
                    className={`pixel-font text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                      profile.farmBucks >= nextPlotCost
                        ? 'bg-[#2f7d22] text-[#f2ffe8]'
                        : 'bg-[#8c1d18] text-[#ffe4e0]'
                    }`}
                  >
                    {nextPlotCost} B
                  </span>
                </button>
              </div>
            )}

          {profile && filters.hud && (
            <div className="pointer-events-none absolute inset-0 z-20">
              <ValleyMapPanel
                activePreset={activePreset}
                onSelectPreset={handleSelectPreset}
              />
              <TopBar
                profile={profile}
                timeOfDay={timeOfDay}
                rainstorm={rainstorm}
                devToolsEnabled={devToolsEnabled}
                editMode={editMode}
                readyPlotCount={readyPlotCount}
                dryPlotCount={dryPlotCount}
                busy={busy}
                onFocusReadyPlots={() => handleSelectPreset('plots')}
                onBatchHarvest={handleBatchHarvest}
                onBatchWater={handleBatchWater}
                onOpenFarmModal={handleOpenFarmTab}
                onOpenMarket={handleOpenMarket}
                onOpenWell={handleWellClick}
                onOpenRainBarrel={handleOpenRainBarrel}
                onOpenHomestead={handleOpenHomestead}
                onOpenProduction={() => handleOpenProduction('stations')}
                onOpenAnimals={handleOpenAnimals}
                onOpenOrderBoard={() => handleOpenOrderBoard('orderBoard')}
                onOpenBoatDock={handleOpenBoatDock}
                onOpenVisitors={() => setVisitorsModalOpen(true)}
                onOpenFishing={() => setFishingModalOpen(true)}
                onOpenVault={() => setVaultModalOpen(true)}
                onOpenTitleMenu={() => setTitleScreenOpen(true)}
                onOpenAutoFarm={() => {
                  setSelectedPlotId(null);
                  setWellModalOpen(false);
                  setFarmModalTab(null);
                  setDevModalOpen(false);
                  setMarketModalOpen(false);
                  setWoodpileModalOpen(false);
                  setOrderBoardOpen(false);
                  setBoatDockOpen(false);
                  setProductionTab(null);
                  setAnimalBarnOpen(false);
                  setAutoFarmModalOpen(true);
                }}
                onOpenWoodpile={handleOpenWoodpile}
                onOpenDevModal={() => {
                  setMarketModalOpen(false);
                  setWoodpileModalOpen(false);
                  setAutoFarmModalOpen(false);
                  setOrderBoardOpen(false);
                  setBoatDockOpen(false);
                  setProductionTab(null);
                  setAnimalBarnOpen(false);
                  setDevModalOpen(true);
                }}
                onToggleEditMode={handleToggleEditMode}
              />
              {!editMode && (
                <WorldEventBanner
                  profile={profile}
                  busy={busy}
                  onClaimEvent={(eventId) => {
                    void runAction(async () => {
                      const res = await apiClient.claimWorldEvent(profile.id, eventId);
                      applySnapshot(res.profile);
                      audioRef.current?.playWater();
                      if (res.waterGained > 0) {
                        pushFloatingReward(`+${res.waterGained.toFixed(2)} W`, 'water', 50, 38);
                        showToast(`Rain Cloud collected: +${res.waterGained.toFixed(2)} Free Water!`);
                      } else {
                        pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 46, 42);
                        pushFloatingReward(`+${res.xpGained} XP`, 'xp', 56, 48);
                        showToast(
                          res.scarecrowAutoRepelled
                            ? `🎃 Scarecrow repelled Crows! +${res.bucksGained} B +${res.xpGained} XP`
                            : `🐦 Crows shooed! +${res.bucksGained} B +${res.xpGained} XP`,
                        );
                      }
                    });
                  }}
                  onBuyMerchantOffer={(eventId, offerId) => {
                    void runAction(async () => {
                      const res = await apiClient.buyMerchantOffer(profile.id, eventId, offerId);
                      applySnapshot(res.profile);
                      audioRef.current?.playCoin();
                      showToast(`Purchased Merchant bundle (-${res.bucksSpent} B)!`);
                    });
                  }}
                />
              )}
              {!editMode && (
                <Hotbar
                  activeTool={activeTool}
                  level={profile.level}
                  inventory={profile.inventory}
                  onSelectTool={handleSelectTool}
                  onOpenShed={handleOpenShed}
                />
              )}
              {!editMode &&
                !selectedPlotId &&
                !wellModalOpen &&
                !rainBarrelModalOpen &&
                !homesteadHubOpen &&
                !marketModalOpen &&
                !woodpileModalOpen &&
                !autoFarmModalOpen &&
                !orderBoardOpen &&
                !boatDockOpen &&
                !productionTab &&
                !animalBarnOpen &&
                !farmModalTab &&
                !devModalOpen && (
                  <>
                    <TutorialOverlay
                      tutorial={profile.quests.tutorial}
                      tutorialSkipped={profile.quests.tutorialSkipped}
                      busy={busy}
                      onFocusTarget={handleFocusQuestTarget}
                      onClaimQuest={handleClaimQuest}
                      onSkipTutorial={handleSkipTutorial}
                    />
                    <QuestHudTracker
                      quests={profile.quests}
                      busy={busy}
                      onFocusTarget={handleFocusQuestTarget}
                      onClaimQuest={handleClaimQuest}
                      onOpenHub={handleOpenHomestead}
                    />
                  </>
                )}
            </div>
          )}

          {profile && editMode && (
            <EditModeBar
              selectedPlacement={selectedEditPlacement}
              pendingPlotCost={nextPlotCost}
              hasChanges={hasEditChanges}
              busy={busy}
              onRotate={handleRotateSelected}
              onSave={handleSaveLayout}
              onCancel={handleRequestCloseEditMode}
            />
          )}

          {profile && editMode && editCloseWarningOpen && (
            <div
              data-testid="edit-unsaved-warning"
              className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-3"
            >
              <div className="wood-panel w-full max-w-[380px] flex flex-col p-3.5 gap-3 text-[#3d210f]">
                <div className="pixel-font text-xs sm:text-sm font-bold text-[#991b1b]">
                  ⚠️ UNSAVED LAYOUT CHANGES
                </div>
                <div className="wood-inner p-2.5 text-xs text-[#4a2610] leading-relaxed">
                  You made changes in Edit Mode that have not been saved yet. Do you want to save
                  before closing, or discard your edits?
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    data-testid="edit-warning-keep-btn"
                    disabled={busy}
                    onClick={() => setEditCloseWarningOpen(false)}
                    className="zone-chip pixel-font px-2.5 py-1.5 font-bold"
                  >
                    Keep Editing
                  </button>
                  <button
                    type="button"
                    data-testid="edit-warning-discard-btn"
                    disabled={busy}
                    onClick={handleDiscardEditMode}
                    className="zone-chip pixel-font px-2.5 py-1.5 font-bold text-[#991b1b]"
                  >
                    ✕ Discard & Close
                  </button>
                  <button
                    type="button"
                    data-testid="edit-warning-save-btn"
                    disabled={busy}
                    onClick={handleSaveLayout}
                    className="zone-chip active pixel-font px-2.5 py-1.5 font-bold"
                  >
                    ✓ Save & Close
                  </button>
                </div>
              </div>
            </div>
          )}

          <GraphicsDrawer
            filters={filters}
            timeOfDay={timeOfDay}
            lockToDay={lockToDay}
            rainstorm={rainstorm}
            isPlaying={isPlaying}
            activePreset={activePreset}
            audioSettings={audioSettings}
            onToggleFilter={handleToggleFilter}
            onChangeTimeOfDay={handleChangeTimeOfDay}
            onToggleLockToDay={handleToggleLockToDay}
            onToggleRainstorm={handleToggleRainstorm}
            onTogglePlay={handleTogglePlay}
            onSelectPreset={handleSelectPreset}
            onChangeAudioSettings={(next) => {
              const clean = saveAudioSettings(next);
              setAudioSettings(clean);
            }}
          />

          {profile && selectedPlot && (
            <PlotResourceModal
              profile={profile}
              plot={selectedPlot}
              busy={busy}
              onClose={() => setSelectedPlotId(null)}
              onPlant={handlePlantPlot}
              onWater={handleWaterPlot}
              onHarvest={handleHarvestPlot}
              onCompost={handleCompostPlot}
              onOpenSeedShop={() => {
                setSelectedPlotId(null);
                setFarmModalTab('shop');
              }}
            />
          )}

          {profile && selectedSprinkler && (
            <SprinklerModal
              profile={profile}
              sprinkler={selectedSprinkler}
              busy={busy}
              onClose={() => setSelectedSprinklerId(null)}
              onFill={(sprinklerId, amount) => {
                void runAction(async () => {
                  const res = await apiClient.fillSprinkler(profile.id, sprinklerId, amount);
                  applySnapshot(res.profile);
                  managerRef.current?.performFarmerAction(sprinklerId, 'water', true);
                  showToast(`Filled sprinkler with +${amount.toFixed(1)} W!`);
                });
              }}
            />
          )}

          {profile && wellModalOpen && (
            <WellMinigameModal
              waterBalance={profile.water}
              roundsToday={profile.minigameRoundsToday}
              dailyCap={profile.minigameDailyCap}
              nextAvailableAtMs={profile.nextMinigameAvailableAtMs}
              minigameMeta={profile.minigameMeta}
              rainstormBoost={profile.rainstormBoost}
              onClose={() => setWellModalOpen(false)}
              onStartMinigame={async (gameId) => {
                try {
                  const res = await apiClient.startWellMinigame(profile.id, gameId);
                  return res.roundId;
                } catch (err) {
                  if (err instanceof ApiError) {
                    const friendly = formatDomainError(err.code, err.message);
                    showToast(friendly.message, friendly.action);
                  } else {
                    showToast(err instanceof Error ? err.message : 'Cannot start mini-game');
                  }
                  return null;
                }
              }}
              onCompleteMinigame={async (roundId, score) => {
                try {
                  const res = await apiClient.completeWellMinigame(profile.id, roundId, score);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  pushFloatingReward(`+${res.waterGained.toFixed(2)} W`, 'water', 46, 40);
                  pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 56, 44);
                  managerRef.current?.performFarmerAction('well', 'water', true);
                  const extras = [
                    res.firstPlayBonusBucks > 0 ? `+${res.firstPlayBonusBucks} First Play!` : '',
                    res.featuredBonusBucks > 0 ? `+${res.featuredBonusBucks} Featured!` : '',
                    res.isNewBest ? '🏆 New Best!' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  showToast(
                    `Well Mini-Game: +${res.waterGained.toFixed(2)} W & +${res.bucksGained} B! ${extras}`.trim(),
                  );
                  return {
                    roundId: res.roundId,
                    waterGained: res.waterGained,
                    bucksGained: res.bucksGained,
                    canClaim2xVideo: res.canClaim2xVideo,
                  };
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed to credit mini-game');
                  return null;
                }
              }}
              onStartAd={async (purpose, roundId) => {
                try {
                  return await apiClient.startAdVideo(profile.id, purpose, roundId);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not start rewarded ad');
                  return null;
                }
              }}
              onClaim2xVideo={async (roundId, adToken) => {
                try {
                  const res = await apiClient.claim2xVideoBonus(profile.id, roundId, adToken);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  pushFloatingReward(`+${res.bonusWaterGained.toFixed(2)} W (2×)`, 'water', 48, 38);
                  showToast(`2× Video Bonus: +${res.bonusWaterGained.toFixed(2)} Backed Water!`);
                  return res.bonusWaterGained;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '2× ad reward failed');
                  return null;
                }
              }}
              onActivateRainstorm={async (adToken) => {
                try {
                  const res = await apiClient.activateRainstorm(profile.id, adToken);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  pushFloatingReward('⛈️ 20× RAINSTORM!', 'water', 50, 34);
                  showToast('20× Rainstorm Boost active for +30m (growth/craft speed only)!');
                  return true;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Rainstorm activation failed');
                  return false;
                }
              }}
            />
          )}

          {profile && homesteadHubOpen && (
            <HomesteadHubModal
              profile={profile}
              busy={busy}
              onClose={() => setHomesteadHubOpen(false)}
              onClaimDailyStreak={() => {
                void runAction(async () => {
                  const res = await apiClient.claimDailyStreak(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(`Day ${res.day}: ${res.reward.label}`, 'bucks', 50, 38);
                  showToast(`Daily Login Day ${res.day} claimed (${res.reward.label})!`);
                });
              }}
              onClaimQuest={handleClaimQuest}
              onStartWheelAd={async () => {
                try {
                  return await apiClient.startAdVideo(profile.id, 'wheel_spin');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not start rewarded video');
                  return null;
                }
              }}
              onSpinWheel={async (mode, adToken) => {
                try {
                  const res = await apiClient.spinWheel(profile.id, mode, adToken);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(
                    res.rewardLabel,
                    res.segment.rewardType === 'bucks' ? 'bucks' : 'water',
                    50,
                    36,
                  );
                  showToast(`Harvest Wheel: ${res.rewardLabel}!`);
                  return res;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Wheel spin failed');
                  return null;
                }
              }}
              onOpenMysteryCrate={async () => {
                try {
                  const res = await apiClient.openMysteryCrate(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(
                    res.rewardLabel,
                    res.drop.rewardType === 'bucks' ? 'bucks' : 'water',
                    52,
                    36,
                  );
                  showToast(`Mystery Crate: ${res.rewardLabel}!`);
                  return res;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not open Mystery Crate');
                  return null;
                }
              }}
              onUpdateCosmetics={async (body) => {
                await runAction(async () => {
                  const res = await apiClient.updateCosmetics(profile.id, body);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(
                    body.farmSignText !== undefined
                      ? `Updated farm sign: "${res.profile.cosmetics.farmSignText}"`
                      : 'Updated farmer outfit!',
                  );
                });
              }}
              onClaimSeasonalTier={async (tierIndex) => {
                try {
                  const res = await apiClient.claimSeasonalTier(profile.id, tierIndex);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(`+${res.rewardBucks} B`, 'bucks', 50, 36);
                  showToast(
                    `Seasonal Reward Claimed: +${res.rewardBucks} B, +${res.rewardFreeWater.toFixed(2)} Free W!`,
                  );
                  return res;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Seasonal claim failed');
                  return null;
                }
              }}
            />
          )}

          {profile && rainBarrelModalOpen && (
            <RainBarrelModal
              profile={profile}
              busy={busy}
              onClose={() => setRainBarrelModalOpen(false)}
              onCollect={() => {
                void runAction(async () => {
                  const res = await apiClient.collectRainBarrel(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  pushFloatingReward(`+${res.waterCollected.toFixed(2)} W`, 'water', 42, 42);
                  showToast(`Collected +${res.waterCollected.toFixed(2)} Free Water from Rain Barrel!`);
                });
              }}
              onUpgrade={() => {
                void runAction(async () => {
                  const res = await apiClient.upgradeRainBarrel(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(`Upgraded Rain Barrel to Tier ${res.profile.rainBarrel.tier}!`);
                });
              }}
            />
          )}

          {profile && productionTab && (
            <ProductionModal
              profile={profile}
              activeTab={productionTab}
              busy={busy}
              onChangeTab={setProductionTab}
              onClose={() => setProductionTab(null)}
              onOpenBarnTab={() => handleOpenFarmTab('barn')}
              onBuildBuilding={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.buildBuilding(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(`Built ${BUILDING_DEFS[kind].name}!`);
                });
              }}
              onUpgradeSlots={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.upgradeBuildingSlots(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  showToast(`Added +1 queue slot to ${BUILDING_DEFS[kind].name}!`);
                });
              }}
              onStartJob={(kind, recipeId) => {
                void runAction(async () => {
                  const res = await apiClient.startProductionJob(profile.id, kind, recipeId);
                  applySnapshot(res.profile);
                  audioRef.current?.playPlant();
                  showToast(`Started crafting in ${BUILDING_DEFS[kind].name}!`);
                });
              }}
              onCollectJob={(jobId) => {
                void runAction(async () => {
                  const res = await apiClient.collectProductionJob(profile.id, jobId);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  const label = ITEM_DEFS[res.outputItemKey]?.name ?? res.outputItemKey;
                  pushFloatingReward(`+${res.quantity} ${label}`, 'xp', 48, 42);
                  pushFloatingReward(`+${res.xpGained} XP`, 'xp', 56, 48);
                  showToast(`Collected ${res.quantity}× ${label} (+${res.xpGained} XP)!`);
                });
              }}
              onMineQuarry={() => {
                void runAction(async () => {
                  const res = await apiClient.mineQuarry(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playChop();
                  pushFloatingReward(`+${res.stoneGained} Stone`, 'wood', 42, 42);
                  if (res.ironGained > 0) {
                    pushFloatingReward(`+${res.ironGained} Iron Ore`, 'xp', 54, 38);
                  }
                  if (res.goldOreGained > 0) {
                    pushFloatingReward(`+${res.goldOreGained} Gold Ore`, 'bucks', 50, 34);
                  }
                  const parts = [`+${res.stoneGained} Stone`];
                  if (res.ironGained > 0) parts.push(`+${res.ironGained} Iron Ore`);
                  if (res.goldOreGained > 0) parts.push(`+${res.goldOreGained} Gold Ore`);
                  showToast(`Quarry mined: ${parts.join(', ')} (+${res.xpGained} XP)!`);
                });
              }}
              onUpgradeTool={(toolKind) => {
                void runAction(async () => {
                  const res = await apiClient.upgradeTool(profile.id, toolKind);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(`Upgraded ${toolKind.toUpperCase()} to Tier ${res.newTier}!`);
                });
              }}
            />
          )}

          {profile && animalBarnOpen && (
            <AnimalBarnModal
              profile={profile}
              busy={busy}
              onClose={() => setAnimalBarnOpen(false)}
              onOpenBarnTab={() => handleOpenFarmTab('barn')}
              onBuildPen={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.buildAnimalPen(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(`Built ${ANIMAL_PEN_DEFS[kind].name}!`);
                });
              }}
              onBuyAnimal={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.buyAnimal(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  showToast(`Added a new ${ANIMAL_PEN_DEFS[kind].animalName}!`);
                });
              }}
              onFeedPen={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.feedAnimalPen(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  showToast(`Fed ${ANIMAL_PEN_DEFS[kind].name}!`);
                });
              }}
              onCollectPen={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.collectAnimalPen(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  const label = ITEM_DEFS[res.productItemKey]?.name ?? res.productItemKey;
                  pushFloatingReward(`+${res.quantity} ${label}`, 'bucks', 48, 42);
                  pushFloatingReward(`+${res.xpGained} XP`, 'xp', 56, 48);
                  showToast(`Collected ${res.quantity}× ${label} (+${res.xpGained} XP)!`);
                });
              }}
              onRevivePen={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.reviveAnimalPen(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  showToast(`Revived ${ANIMAL_PEN_DEFS[kind].name} with Recovery Tonic!`);
                });
              }}
            />
          )}

          {profile && marketModalOpen && (
            <MarketModal
              profile={profile}
              busy={busy}
              onClose={() => setMarketModalOpen(false)}
              onBuySeeds={(cropId, qty) => {
                void runAction(async () => {
                  const res = await apiClient.buySeeds(profile.id, cropId, qty);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  managerRef.current?.performFarmerAction('market', 'market', true);
                  showToast(`Bought ${qty} ${CROP_CONFIGS[cropId].name} seed(s)`);
                });
              }}
              onSellCrop={(cropId, qty, currency) => {
                void runAction(async () => {
                  const res = await apiClient.sellCrop(profile.id, cropId, qty, currency);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  const cropCfg = CROP_CONFIGS[cropId];
                  if (currency === 'gold') {
                    pushFloatingReward(`+${(qty * cropCfg.sellGoldPerUnit).toFixed(2)} HG`, 'gold', 52, 42);
                  } else {
                    pushFloatingReward(`+${qty * cropCfg.sellBucksPerUnit} B`, 'bucks', 52, 42);
                  }
                  managerRef.current?.performFarmerAction('market', 'market', true);
                  showToast(
                    `Sold ${qty} ${CROP_CONFIGS[cropId].name} for ${currency === 'gold' ? 'Harvest Gold' : 'Farm Bucks'}!`,
                  );
                });
              }}
              onSellItem={(itemKey, qty, currency) => {
                void runAction(async () => {
                  const res = await apiClient.sellItem(profile.id, itemKey, qty, currency);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  const def = ITEM_DEFS[itemKey];
                  const label = def?.name ?? itemKey;
                  if (currency === 'gold' && def) {
                    pushFloatingReward(`+${(qty * def.sellGoldPerUnit).toFixed(2)} HG`, 'gold', 52, 42);
                  } else if (def) {
                    pushFloatingReward(`+${qty * def.sellBucksPerUnit} B`, 'bucks', 52, 42);
                  }
                  managerRef.current?.performFarmerAction('market', 'market', true);
                  showToast(
                    `Sold ${qty} ${label} for ${currency === 'gold' ? 'Harvest Gold' : 'Farm Bucks'}!`,
                  );
                });
              }}
              onConvertCropToSeeds={handleConvertCropToSeeds}
              onListStandItem={(slotIndex, itemKey, qty, pricePerUnitBucks) => {
                void runAction(async () => {
                  const res = await apiClient.listStandItem(
                    profile.id,
                    slotIndex,
                    itemKey,
                    qty,
                    pricePerUnitBucks,
                  );
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  showToast(`Listed ${qty}× on Roadside Stand slot #${slotIndex + 1}!`);
                });
              }}
              onCollectStandSlot={(slotIndex) => {
                void runAction(async () => {
                  const res = await apiClient.collectStandSlot(profile.id, slotIndex);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 50, 42);
                  showToast(`Collected +${res.bucksGained} Farm Bucks from Roadside Stand!`);
                });
              }}
              onCancelStandSlot={(slotIndex) => {
                void runAction(async () => {
                  const res = await apiClient.cancelStandSlot(profile.id, slotIndex);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  showToast('Returned Roadside Stand items to your Shed.');
                });
              }}
            />
          )}

          {profile && orderBoardOpen && (
            <OrderBoardModal
              profile={profile}
              busy={busy}
              onClose={() => setOrderBoardOpen(false)}
              onDeliverOrder={(orderId, itemKey) => {
                void runAction(async () => {
                  const res = await apiClient.deliverTruckOrder(profile.id, orderId, itemKey);
                  applySnapshot(res.profile);
                  if (res.truckDeparted) {
                    audioRef.current?.playOrderComplete();
                    pushFloatingReward(`+${res.rewardBucks} B`, 'bucks', 46, 42);
                    if (res.rewardGold > 0) {
                      pushFloatingReward(`+${res.rewardGold.toFixed(2)} HG`, 'gold', 56, 38);
                    }
                    pushFloatingReward(`+${res.rewardXp} XP`, 'xp', 50, 48);
                    managerRef.current?.triggerTruckDeparture();
                    const goldMsg =
                      res.rewardGold > 0 ? ` +${res.rewardGold.toFixed(2)} HG` : '';
                    showToast(
                      `${res.hotStreakBonus ? '🔥 HOT STREAK BONUS! ' : ''}Truck departed! +${res.rewardBucks} B${goldMsg} +${res.rewardXp} XP`,
                    );
                  } else {
                    audioRef.current?.playUiClick();
                    showToast(
                      `Loaded ${res.deliveredUnits} item(s) onto truck! Finish order to dispatch.`,
                    );
                  }
                });
              }}
              onRerollOrder={(orderId) => {
                void runAction(async () => {
                  const res = await apiClient.rerollTruckOrder(profile.id, orderId);
                  applySnapshot(res.profile);
                  showToast('Order rotated on the board!');
                });
              }}
            />
          )}

          {profile && boatDockOpen && (
            <BoatDockModal
              profile={profile}
              busy={busy}
              onClose={() => setBoatDockOpen(false)}
              onLoadCrate={(crateIndex) => {
                void runAction(async () => {
                  const res = await apiClient.loadBoatCrate(profile.id, crateIndex);
                  applySnapshot(res.profile);
                  if (res.boatDeparted) {
                    audioRef.current?.playOrderComplete();
                    pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 46, 42);
                    if (res.goldGained > 0) {
                      pushFloatingReward(`+${res.goldGained.toFixed(2)} HG`, 'gold', 56, 38);
                    }
                    managerRef.current?.triggerBoatDeparture();
                    const goldMsg =
                      res.goldGained > 0 ? ` +${res.goldGained.toFixed(2)} HG` : '';
                    showToast(
                      `Cargo boat sailed! +${res.bucksGained} B${goldMsg} +${res.xpGained} XP`,
                    );
                  } else if (res.crateFilled) {
                    audioRef.current?.playCoin();
                    pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 50, 44);
                    showToast(
                      `Crate #${res.crateIndex + 1} filled! +${res.bucksGained} B +${res.xpGained} XP`,
                    );
                  } else {
                    showToast(`Loaded ${res.deliveredUnits} item(s) into Crate #${res.crateIndex + 1}!`);
                  }
                });
              }}
            />
          )}

          {profile && woodpileModalOpen && (
            <WoodpileModal
              profile={profile}
              onClose={() => setWoodpileModalOpen(false)}
              onOpenShed={handleOpenShed}
              onOpenBarn={handleOpenBarn}
            />
          )}

          {profile && autoFarmModalOpen && (
            <AutoFarmModal
              profile={profile}
              busy={busy}
              onClose={() => setAutoFarmModalOpen(false)}
              onUpdateSettings={(patch: UpdateAutoFarmRequest) => {
                void runAction(async () => {
                  const res = await apiClient.updateAutoFarmSettings(profile.id, patch);
                  applySnapshot(res.profile);
                  autoFarmShedBlockedRef.current = false;
                  if (res.profile.autoHarvest && res.profile.plots.some((p) => p.stage === 'mature')) {
                    await triggerAutoFarm(res.profile.id);
                  }
                });
              }}
            />
          )}

          {profile && farmModalTab && (
            <FarmModal
              profile={profile}
              activeTab={farmModalTab}
              busy={busy}
              onChangeTab={setFarmModalTab}
              onClose={() => setFarmModalTab(null)}
              onBuySeeds={(cropId, qty) => {
                void runAction(async () => {
                  const res = await apiClient.buySeeds(profile.id, cropId, qty);
                  applySnapshot(res.profile);
                  showToast(`Bought ${qty} ${CROP_CONFIGS[cropId].name} seed(s)`);
                });
              }}
              onSellCrop={(cropId, qty, currency) => {
                void runAction(async () => {
                  const res = await apiClient.sellCrop(profile.id, cropId, qty, currency);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  showToast(`Sold ${qty} ${CROP_CONFIGS[cropId].name} for ${currency === 'gold' ? 'Harvest Gold' : 'Farm Bucks'}!`);
                });
              }}
              onConvertCropToSeeds={handleConvertCropToSeeds}
              onUpgradeShed={() => {
                void runAction(async () => {
                  const res = await apiClient.upgradeShed(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  managerRef.current?.performFarmerAction('shed', 'repair', true);
                  showToast(`Shed upgraded to ${res.profile.shedCapacity} capacity!`);
                });
              }}
              onRepairBarn={() => {
                void runAction(async () => {
                  const res = await apiClient.repairBarn(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  managerRef.current?.performFarmerAction('brokenBarn', 'repair', true);
                  showToast('Red Barn Repaired! (+15 Shed capacity unlocked)');
                });
              }}
              onBuyPlot={() => handleBuyPlot()}
              onBuySprinkler={(initialWater) => handleBuySprinkler(initialWater)}
              onPlantOrchardTree={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.plantOrchardTree(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playPlant();
                  showToast(`Planted perennial ${kind === 'apple' ? 'Apple' : 'Cherry'} Tree!`);
                });
              }}
              onWaterOrchardTree={(treeId) => {
                void runAction(async () => {
                  const res = await apiClient.waterOrchardTree(profile.id, treeId);
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  showToast('Watered perennial orchard tree!');
                });
              }}
              onHarvestOrchardTree={(treeId) => {
                void runAction(async () => {
                  const res = await apiClient.harvestOrchardTree(profile.id, treeId);
                  applySnapshot(res.profile);
                  audioRef.current?.playCoin();
                  const label = ITEM_DEFS[res.fruitItemKey]?.name ?? 'Fruit';
                  pushFloatingReward(`+${res.quantity} ${label}`, 'bucks', 48, 42);
                  pushFloatingReward(`+${res.xpGained} XP`, 'xp', 56, 48);
                  showToast(`Harvested ${res.quantity}× ${label} (+${res.xpGained} XP)!`);
                });
              }}
              onBuyDecor={(kind) => {
                void runAction(async () => {
                  const res = await apiClient.buyDecor(profile.id, kind);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  showToast(
                    `Placed decor! Farm Beauty: ${res.profile.farmBeauty.beautyScore} (+${res.profile.farmBeauty.xpBonusPct}% Harvest XP)`,
                  );
                });
              }}
            />
          )}

          {profile && visitorsModalOpen && (
            <VillagersModal
              profile={profile}
              busy={busy}
              onClose={() => setVisitorsModalOpen(false)}
              onFulfillVisitor={(visitorId) => {
                void runAction(async () => {
                  const res = await apiClient.fulfillVisitor(profile.id, visitorId);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(`+${res.rewardBucks} B`, 'bucks', 46, 42);
                  pushFloatingReward(`+${res.rewardXp} XP`, 'xp', 56, 48);
                  showToast(`Visitor delighted! +${res.rewardBucks} B & +${res.rewardXp} XP`);
                });
              }}
              onDismissVisitor={(visitorId) => {
                void runAction(async () => {
                  const res = await apiClient.dismissVisitor(profile.id, visitorId);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                  showToast('Visitor departed; a new neighbor is on the way!');
                });
              }}
            />
          )}

          {profile && vaultModalOpen && (
            <VaultModal
              profile={profile}
              devToolsEnabled={devToolsEnabled}
              busy={busy}
              onClose={() => setVaultModalOpen(false)}
              onBindAccount={async (email, password) => {
                await runAction(async () => {
                  const res = await apiClient.bindAccount(profile.id, { email, password });
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(`Account bound to ${res.email}! Offerwalls & cashout unlocked.`);
                });
              }}
              onSimulateOfferwall={(provider, revenueUsd, offerTitle) => {
                void runAction(async () => {
                  const res = await apiClient.devSimulateOfferwall(profile.id, {
                    provider,
                    revenueUsd,
                    offerTitle,
                  });
                  applySnapshot(res.profile);
                  audioRef.current?.playWater();
                  pushFloatingReward(`+${res.postback.waterCredited} Backed W`, 'water', 50, 34);
                  showToast(
                    `Offerwall (${res.postback.provider}): +${res.postback.waterCredited} W & +${res.postback.bucksBonus} B!`,
                  );
                });
              }}
              onConvertGoldToBucks={async (amountGold, source) => {
                await runAction(async () => {
                  const res = await apiClient.convertGoldToBucks(profile.id, { amountGold, source });
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 50, 36);
                  showToast(`Converted ${res.goldConverted} HG → +${res.bucksGained} Farm Bucks (1.25×)!`);
                });
              }}
              onRequestWithdrawal={async (method, destination, amountGold) => {
                await runAction(async () => {
                  const res = await apiClient.requestWithdrawal(profile.id, {
                    method,
                    destination,
                    amountGold,
                    idempotencyKey: crypto.randomUUID(),
                  });
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  showToast(
                    `Withdrawal queued: ${res.withdrawal.amountGold} HG ($${res.withdrawal.amountUsd.toFixed(2)})!`,
                  );
                });
              }}
              onAdminReviewWithdrawal={async (withdrawalId, decision) => {
                await runAction(async () => {
                  const res = await apiClient.devReviewWithdrawal(withdrawalId, { decision });
                  await refreshProfile(profile.id);
                  audioRef.current?.playOrderComplete();
                  showToast(`Admin ${decision}: withdrawal ${res.withdrawal.status}.`);
                });
              }}
            />
          )}

          {profile && fishingModalOpen && (
            <FishingModal
              profile={profile}
              busy={busy}
              onClose={() => setFishingModalOpen(false)}
              onCastLine={async (timingScore) => {
                try {
                  const res = await apiClient.castFishingLine(profile.id, timingScore);
                  applySnapshot(res.profile);
                  audioRef.current?.playOrderComplete();
                  pushFloatingReward(`+${res.bucksGained} B`, 'bucks', 52, 42);
                  showToast(`Caught ${res.catchItem.label}! +${res.bucksGained} B & +2 ★`);
                  return res;
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Fishing cast failed');
                  return null;
                }
              }}
            />
          )}

          {profile && profile.offlineSummary && !titleScreenOpen && !editMode && !wellModalOpen && !devModalOpen && (
            <OfflineSummaryModal
              summary={profile.offlineSummary}
              busy={busy}
              onAcknowledge={() => {
                void runAction(async () => {
                  const res = await apiClient.ackOfflineSummary(profile.id);
                  applySnapshot(res.profile);
                  audioRef.current?.playUiClick();
                });
              }}
            />
          )}

          {profile && titleScreenOpen && (
            <TitleScreenModal
              profile={profile}
              profiles={profiles}
              busy={busy}
              onPlay={() => setTitleScreenOpen(false)}
              onSwitchProfile={(id) => {
                void runAction(async () => {
                  await refreshProfile(id);
                  showToast('Switched active farm profile');
                });
              }}
              onCreateProfile={(name) => {
                void runAction(async () => {
                  const res = await apiClient.createProfile(name);
                  const listRes = await apiClient.listProfiles();
                  setProfiles(listRes.profiles);
                  applySnapshot(res.profile);
                  showToast(`Created farm "${res.profile.name}"!`);
                });
              }}
            />
          )}

          {profile && devToolsEnabled && devModalOpen && (
            <DevProfileInspector
              key={`${profile.id}-${profile.serverTimeMs}`}
              profiles={profiles}
              profile={profile}
              busy={busy}
              onClose={() => setDevModalOpen(false)}
              onSwitchProfile={(id) => {
                void runAction(async () => {
                  await refreshProfile(id);
                  showToast('Switched active profile');
                });
              }}
              onCreateProfile={(name) => {
                void runAction(async () => {
                  const res = await apiClient.createProfile(name);
                  const listRes = await apiClient.listProfiles();
                  setProfiles(listRes.profiles);
                  applySnapshot(res.profile);
                  showToast(`Created profile "${res.profile.name}"`);
                });
              }}
              onResetProfile={(id) => {
                void runAction(async () => {
                  const res = await apiClient.resetProfile(id);
                  const listRes = await apiClient.listProfiles();
                  setProfiles(listRes.profiles);
                  applySnapshot(res.profile);
                  showToast('Reset profile to Lv 1 starter state');
                });
              }}
              onDeleteProfile={(id) => {
                void runAction(async () => {
                  const res = await apiClient.deleteProfile(id);
                  setProfiles(res.profiles);
                  if (res.profiles[0]) {
                    const snapRes = await apiClient.getProfile(res.profiles[0].id);
                    applySnapshot(snapRes.profile);
                  }
                  showToast('Deleted profile');
                });
              }}
              onPatchProfile={(patch: DevPatchProfileRequest) => {
                void runAction(async () => {
                  const res = await apiClient.devPatchProfile(profile.id, patch);
                  const listRes = await apiClient.listProfiles();
                  setProfiles(listRes.profiles);
                  applySnapshot(res.profile);
                  showToast(
                    patch.fastForwardSeconds
                      ? `Fast-forwarded timers +${Math.round(patch.fastForwardSeconds / 60)}m`
                      : 'Updated dev profile state',
                  );
                });
              }}
            />
          )}
          {profile && levelUpLevel !== null && (
            <LevelUpModal level={levelUpLevel} onClose={() => setLevelUpLevel(null)} />
          )}
          {choppingTasks.length > 0 && (
            <div className="pointer-events-auto absolute bottom-24 left-1/2 z-30 flex -translate-x-1/2 flex-col gap-1.5">
              {choppingTasks.map((task) => {
                const remSec = Math.max(0, Math.ceil((task.endsAtMs - chopNowMs) / 1000));
                const pct = Math.min(100, Math.max(0, ((60 - remSec) / 60) * 100));
                return (
                  <div
                    key={task.treeId}
                    className="flex items-center gap-3 rounded-xl border border-amber-300/60 bg-stone-900/90 px-4 py-2 text-sm text-amber-100 shadow-lg backdrop-blur-sm"
                  >
                    <span className="font-semibold">Chopping tree… {remSec}s</span>
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-stone-700">
                      <div
                        className="h-full bg-amber-400 transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChoppingTasks((prev) =>
                          prev.filter((t) => t.treeId !== task.treeId),
                        );
                        managerRef.current?.releaseFarmerAction(task.treeId);
                      }}
                      className="rounded-md bg-stone-700 px-2 py-0.5 text-xs font-medium text-stone-200 hover:bg-stone-600"
                    >
                      Cancel
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        <DesktopSidebarAdSlot />
      </div>

      <MobileBottomAdSlot />
    </div>
  );
}
export default App;
