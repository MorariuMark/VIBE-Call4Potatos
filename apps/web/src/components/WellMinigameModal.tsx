import type { PlayableMinigameId } from '@valleyyield/shared';
import { useEffect, useState } from 'react';
import { CrowShooterGame, type MinigameRewardResult } from '../minigames/crowShooter/CrowShooterGame.js';
import { WhackAMoleGame } from '../minigames/whackAMole/WhackAMoleGame.js';
import { FarmMemoryGame } from '../minigames/farmMemory/FarmMemoryGame.js';
import { CropCrushGame } from '../minigames/cropCrush/CropCrushGame.js';
import { RainCatcherGame } from '../minigames/rainCatcher/RainCatcherGame.js';
import { WellPumpGame } from '../minigames/wellPump/WellPumpGame.js';

interface WellMinigameModalProps {
  waterBalance: number;
  roundsToday: number;
  dailyCap: number;
  nextAvailableAtMs: number | null;
  onClose: () => void;
  onStartMinigame: (gameId: PlayableMinigameId) => Promise<string | null>;
  onCompleteMinigame: (
    roundId: string,
    score?: number,
  ) => Promise<MinigameRewardResult | null>;
}

interface MinigameThumb {
  id: string;
  playableId?: PlayableMinigameId;
  title: string;
  tag: string;
  reward: string;
  gradient: string;
  comingSoon?: boolean;
  icon: JSX.Element;
}

const MINIGAME_THUMBS: MinigameThumb[] = [
  {
    id: 'rain_catcher',
    playableId: 'rain_catcher',
    title: 'Rain Catcher',
    tag: '10s Reflex',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#2864b8] to-[#4fa8ff]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="6" y="4" width="2" height="4" fill="#b8ebff" />
        <rect x="11" y="2" width="2" height="5" fill="#ffffff" />
        <rect x="16" y="5" width="2" height="4" fill="#b8ebff" />
        <rect x="5" y="13" width="14" height="7" fill="#9c5d2f" />
        <rect x="7" y="14" width="10" height="3" fill="#4aa6ff" />
        <rect x="4" y="12" width="16" height="2" fill="#6b3a1b" />
      </svg>
    ),
  },
  {
    id: 'well_pump',
    playableId: 'well_pump',
    title: 'Well Pump Rhythm',
    tag: '10s Timing',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#1f528c] to-[#3c8ce0]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="10" y="4" width="4" height="14" fill="#8e95a1" />
        <rect x="5" y="7" width="12" height="3" fill="#c7d1de" />
        <rect x="14" y="13" width="5" height="3" fill="#58606e" />
        <rect x="17" y="16" width="2" height="5" fill="#66ccff" />
      </svg>
    ),
  },
  {
    id: 'crow_scare',
    playableId: 'crow_scare',
    title: 'Crow Shooter',
    tag: '30s FPS',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#365a8a] to-[#5e8ac4]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="6" y="10" width="10" height="6" fill="#232530" />
        <rect x="14" y="7" width="5" height="5" fill="#232530" />
        <rect x="19" y="9" width="3" height="2" fill="#ffb02e" />
        <rect x="16" y="8" width="1" height="1" fill="#ffffff" />
        <rect x="3" y="8" width="4" height="3" fill="#3a3e4f" />
        <circle cx="12" cy="12" r="9" fill="none" stroke="#ff5c4d" strokeWidth="1.4" />
        <rect x="11" y="2" width="2" height="3" fill="#ff5c4d" />
        <rect x="11" y="19" width="2" height="3" fill="#ff5c4d" />
      </svg>
    ),
  },
  {
    id: 'whack_a_mole',
    playableId: 'whack_a_mole',
    title: 'Whack-a-Mole',
    tag: '30s Reflex',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#6b3f1e] to-[#a86a38]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        {/* Dirt mound */}
        <rect x="4" y="17" width="16" height="4" fill="#543018" />
        <rect x="6" y="15" width="12" height="3" fill="#704222" />
        {/* Cute mole head */}
        <rect x="7" y="9" width="10" height="7" fill="#8f5b38" />
        <rect x="9" y="12" width="6" height="3" fill="#f4a3a8" />
        <rect x="9" y="10" width="2" height="2" fill="#121010" />
        <rect x="13" y="10" width="2" height="2" fill="#121010" />
        {/* Wooden hammer */}
        <rect x="13" y="3" width="7" height="4" fill="#d93829" />
        <rect x="14" y="4" width="5" height="2" fill="#d98a47" />
        <rect x="15" y="7" width="2" height="6" fill="#e8be82" />
      </svg>
    ),
  },
  {
    id: 'farm_memory',
    playableId: 'farm_memory',
    title: 'Farm Memory',
    tag: '45s Memory',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#8c2d23] to-[#cc543d]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        {/* Back card */}
        <rect x="3" y="4" width="10" height="14" fill="#9c2b21" />
        <rect x="4" y="5" width="8" height="12" fill="#c73c2e" />
        <rect x="7" y="9" width="2" height="4" fill="#ffd54f" />
        {/* Front card */}
        <rect x="10" y="6" width="11" height="14" fill="#4a2610" />
        <rect x="11" y="7" width="9" height="12" fill="#fff6e3" />
        <rect x="14" y="10" width="3" height="5" fill="#f7c844" />
        <rect x="13" y="15" width="5" height="2" fill="#d93829" />
      </svg>
    ),
  },
  {
    id: 'crop_crush',
    playableId: 'crop_crush',
    title: 'Crop Crush',
    tag: '45s Match-3',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#9e3b8a] to-[#e066b8]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="4" y="4" width="7" height="7" rx="1" fill="#e63946" />
        <rect x="13" y="4" width="7" height="7" rx="1" fill="#f5c72e" />
        <rect x="4" y="13" width="7" height="7" rx="1" fill="#3a66d6" />
        <rect x="13" y="13" width="7" height="7" rx="1" fill="#f07124" />
        <rect x="6" y="6" width="2" height="2" fill="#ffffff" />
        <rect x="15" y="6" width="2" height="2" fill="#ffffff" />
      </svg>
    ),
  },
];

export function WellMinigameModal({
  waterBalance,
  roundsToday,
  dailyCap,
  nextAvailableAtMs,
  onClose,
  onStartMinigame,
  onCompleteMinigame,
}: WellMinigameModalProps) {
  const [activeGameId, setActiveGameId] = useState<PlayableMinigameId | null>(null);
  const [activeRoundId, setActiveRoundId] = useState<string | null>(null);
  const [startingGameId, setStartingGameId] = useState<PlayableMinigameId | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isRainCatcher = activeGameId === 'rain_catcher';
  const isWellPump = activeGameId === 'well_pump';
  const isCrowShooter = activeGameId === 'crow_scare';
  const isWhackAMole = activeGameId === 'whack_a_mole';
  const isFarmMemory = activeGameId === 'farm_memory';
  const isCropCrush = activeGameId === 'crop_crush';
  const isPlayableMinigame =
    isRainCatcher || isWellPump || isCrowShooter || isWhackAMole || isFarmMemory || isCropCrush;

  useEffect(() => {
    if (!nextAvailableAtMs || nextAvailableAtMs <= Date.now()) {
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= nextAvailableAtMs) {
        window.clearInterval(id);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [nextAvailableAtMs]);

  const cooldownSeconds =
    nextAvailableAtMs && nextAvailableAtMs > nowMs
      ? Math.max(1, Math.ceil((nextAvailableAtMs - nowMs) / 1000))
      : 0;
  const capReached = roundsToday >= dailyCap;
  const blocked = capReached || cooldownSeconds > 0 || startingGameId !== null;

  const handleLaunchGame = async (gameId: PlayableMinigameId): Promise<boolean> => {
    if (startingGameId) return false;
    setStartingGameId(gameId);
    try {
      const roundId = await onStartMinigame(gameId);
      if (!roundId) return false;
      setActiveRoundId(roundId);
      setActiveGameId(gameId);
      return true;
    } finally {
      setStartingGameId(null);
    }
  };

  const handleFinishActiveRound = async (score: number): Promise<MinigameRewardResult | null> => {
    if (!activeRoundId) return null;
    return onCompleteMinigame(activeRoundId, score);
  };

  return (
    <div
      data-testid="well-minigame-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/60 flex items-center justify-center p-2 sm:p-3"
    >
      <div
        className={`wood-panel w-full flex flex-col p-3 gap-2.5 text-[#3d210f] transition-all ${
          isPlayableMinigame ? 'max-w-[920px] max-h-[95%]' : 'max-w-[500px] max-h-[88%]'
        }`}
      >
        {/* Stylized Well Header */}
        <div className="rounded-md bg-gradient-to-r from-[#1c4b82] via-[#2864b8] to-[#1c4b82] border-2 border-[#122d52] p-2.5 flex items-center justify-between gap-2 text-[#eef8ff] shadow-inner">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#12335e] border-2 border-[#7dc7ff] flex items-center justify-center text-lg">
              {isRainCatcher
                ? '⛈️'
                : isWellPump
                  ? '⛲'
                  : isCrowShooter
                    ? '🎯'
                    : isWhackAMole
                      ? '🔨'
                      : isFarmMemory
                        ? '🃏'
                        : isCropCrush
                          ? '🍓'
                          : '💧'}
            </div>
            <div>
              <div className="pixel-font text-xs sm:text-sm font-bold tracking-wide">
                {isRainCatcher
                  ? 'RAIN CATCHER — STORM BUCKET'
                  : isWellPump
                    ? 'WELL PUMP RHYTHM — PRESSURE GAUGE'
                    : isCrowShooter
                      ? 'CROW SHOOTER — PUMPKIN DEFENSE'
                      : isWhackAMole
                        ? 'WHACK-A-MOLE — GARDEN DEFENSE'
                        : isFarmMemory
                          ? 'FARM MEMORY — BARN TABLE MATCH'
                          : isCropCrush
                            ? 'CROP CRUSH — HARVEST MATCH-3'
                            : 'WATER WELL MINI-GAMES'}
              </div>
              <div data-testid="well-cap-status" className="text-[11px] text-[#b8e2ff]">
                Balance: <span className="font-bold text-white">{waterBalance.toFixed(2)} W</span> • Cap:{' '}
                <span className="font-bold text-white">
                  {roundsToday} / {dailyCap} Today
                </span>
                {cooldownSeconds > 0 && (
                  <span data-testid="well-cooldown-status" className="ml-2 text-[#ffd54f] font-bold">
                    • Cooldown: {cooldownSeconds}s
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-well-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Body: Playable Mini-Game OR Thumbnails Grid */}
        {isRainCatcher ? (
          <RainCatcherGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('rain_catcher')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : isWellPump ? (
          <WellPumpGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('well_pump')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : isCrowShooter ? (
          <CrowShooterGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('crow_scare')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : isWhackAMole ? (
          <WhackAMoleGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('whack_a_mole')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : isFarmMemory ? (
          <FarmMemoryGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('farm_memory')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : isCropCrush ? (
          <CropCrushGame
            onBackToWell={() => {
              setActiveGameId(null);
              setActiveRoundId(null);
            }}
            onStartNewRound={() => handleLaunchGame('crop_crush')}
            cooldownSeconds={cooldownSeconds}
            capReached={capReached}
            onFinishRound={handleFinishActiveRound}
          />
        ) : (
          <div className="wood-inner p-2.5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 auto-rows-max gap-2.5">
            {MINIGAME_THUMBS.map((game) => {
              const playableId = game.playableId;
              const isDisabled = Boolean(game.comingSoon || !playableId || blocked);
              return (
                <button
                  key={game.id}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`well-thumb-${game.id}`}
                  onClick={() => {
                    if (!playableId || isDisabled) return;
                    void handleLaunchGame(playableId);
                  }}
                  className={`group text-left rounded-lg border-2 border-[#6b3a1b] overflow-hidden shadow flex flex-col transition-transform ${
                    game.comingSoon
                      ? 'bg-[#e6d7be] opacity-70 cursor-not-allowed'
                      : isDisabled
                        ? 'bg-[#efe2ca] opacity-80 cursor-not-allowed'
                        : 'bg-[#faebd0] hover:bg-[#fff6e3] hover:-translate-y-0.5 cursor-pointer'
                  }`}
                >
                  <div
                    className={`h-24 w-full bg-gradient-to-br ${game.gradient} flex items-center justify-center relative border-b-2 border-[#6b3a1b]`}
                  >
                    <div className="transform transition-transform group-hover:scale-110">
                      {game.icon}
                    </div>
                    <span className="pixel-font absolute top-1.5 right-1.5 text-[8.5px] px-1.5 py-0.5 rounded bg-[#14233b]/85 text-[#9be4ff] border border-[#7dc7ff]/50">
                      {game.tag}
                    </span>
                  </div>
                  <div className="p-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="pixel-font text-[10.5px] font-bold text-[#3d210f]">
                        {game.title}
                      </div>
                      <div className="text-[10.5px] text-[#2864b8] font-semibold">
                        {game.reward}
                      </div>
                    </div>
                    <span
                      className={`zone-chip pixel-font text-[9px] px-2 py-1 font-bold ${
                        game.comingSoon || isDisabled ? 'opacity-60' : 'active'
                      }`}
                    >
                      {game.comingSoon
                        ? 'Soon'
                        : startingGameId === playableId
                          ? 'Starting...'
                          : capReached
                            ? 'Cap Full'
                            : cooldownSeconds > 0
                              ? `Wait ${cooldownSeconds}s`
                              : '▶ Play'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
