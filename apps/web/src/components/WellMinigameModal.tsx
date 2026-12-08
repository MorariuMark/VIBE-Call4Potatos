import { useEffect, useRef, useState } from 'react';
import {
  CrowShooterGame,
  type MinigameRewardResult,
} from '../minigames/crowShooter/CrowShooterGame.js';
import { WhackAMoleGame } from '../minigames/whackAMole/WhackAMoleGame.js';
import { FarmMemoryGame } from '../minigames/farmMemory/FarmMemoryGame.js';
import { CropCrushGame } from '../minigames/cropCrush/CropCrushGame.js';

interface WellMinigameModalProps {
  waterBalance: number;
  onClose: () => void;
  onCompleteMinigame: (
    gameId: string,
    score?: number,
  ) => Promise<MinigameRewardResult | null> | void;
}

interface MinigameThumb {
  id: string;
  title: string;
  tag: string;
  reward: string;
  gradient: string;
  icon: JSX.Element;
}

const MINIGAME_THUMBS: MinigameThumb[] = [
  {
    id: 'rain_catcher',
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
  {
    id: 'bucket_splash',
    title: 'Bucket Splash',
    tag: '10s Aim',
    reward: '+0.55–0.75 W',
    gradient: 'from-[#22709e] to-[#4bc4e8]',
    icon: (
      <svg className="w-11 h-11" viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="8" y="4" width="8" height="3" fill="#593a24" />
        <rect x="6" y="7" width="12" height="11" fill="#6384b0" />
        <rect x="8" y="9" width="8" height="4" fill="#9be4ff" />
        <rect x="4" y="19" width="16" height="2" fill="#dff4ff" />
      </svg>
    ),
  },
];

export function WellMinigameModal({
  waterBalance,
  onClose,
  onCompleteMinigame,
}: WellMinigameModalProps) {
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [loadingGame, setLoadingGame] = useState<MinigameThumb | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const claimedRef = useRef(false);
  const isCrowShooter = activeGameId === 'crow_scare';
  const isWhackAMole = activeGameId === 'whack_a_mole';
  const isFarmMemory = activeGameId === 'farm_memory';
  const isCropCrush = activeGameId === 'crop_crush';
  const isPlayableMinigame = isCrowShooter || isWhackAMole || isFarmMemory || isCropCrush;

  useEffect(() => {
    if (!loadingGame) {
      setLoadProgress(0);
      claimedRef.current = false;
      return;
    }
    setLoadProgress(12);
    const interval = window.setInterval(() => {
      setLoadProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(interval);
          return 100;
        }
        return Math.min(100, prev + 16);
      });
    }, 220);
    return () => window.clearInterval(interval);
  }, [loadingGame]);

  useEffect(() => {
    if (loadingGame && loadProgress >= 100 && !claimedRef.current) {
      claimedRef.current = true;
      void onCompleteMinigame(loadingGame.id);
    }
  }, [loadProgress, loadingGame, onCompleteMinigame]);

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
              {isCrowShooter ? '🎯' : isWhackAMole ? '🔨' : isFarmMemory ? '🃏' : isCropCrush ? '🍓' : '💧'}
            </div>
            <div>
              <div className="pixel-font text-xs sm:text-sm font-bold tracking-wide">
                {isCrowShooter
                  ? 'CROW SHOOTER — PUMPKIN DEFENSE'
                  : isWhackAMole
                    ? 'WHACK-A-MOLE — GARDEN DEFENSE'
                    : isFarmMemory
                      ? 'FARM MEMORY — BARN TABLE MATCH'
                      : isCropCrush
                        ? 'CROP CRUSH — HARVEST MATCH-3'
                        : 'WATER WELL MINI-GAMES'}
              </div>
              <div className="text-[11px] text-[#b8e2ff]">
                Balance: <span className="font-bold text-white">{waterBalance.toFixed(2)} W</span> • Cap: 0 / 15 Today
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

        {/* Body: Playable Mini-Game OR Stub Loader OR Thumbnails Grid */}
        {isCrowShooter ? (
          <CrowShooterGame
            onBackToWell={() => setActiveGameId(null)}
            onFinishRound={(score) => onCompleteMinigame('crow_scare', score)}
          />
        ) : isWhackAMole ? (
          <WhackAMoleGame
            onBackToWell={() => setActiveGameId(null)}
            onFinishRound={(score) => onCompleteMinigame('whack_a_mole', score)}
          />
        ) : isFarmMemory ? (
          <FarmMemoryGame
            onBackToWell={() => setActiveGameId(null)}
            onFinishRound={(score) => onCompleteMinigame('farm_memory', score)}
          />
        ) : isCropCrush ? (
          <CropCrushGame
            onBackToWell={() => setActiveGameId(null)}
            onFinishRound={(score) => onCompleteMinigame('crop_crush', score)}
          />
        ) : loadingGame ? (
          <div
            data-testid="well-minigame-loader"
            className="wood-inner p-4 flex flex-col items-center justify-center gap-3 text-center min-h-[230px]"
          >
            <div className="animate-bounce">{loadingGame.icon}</div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#1c4b82]">
              {loadProgress < 100
                ? `DRAWING WATER FOR ${loadingGame.title.toUpperCase()}...`
                : `+0.60 W & +5 B CREDITED!`}
            </div>
            <div className="w-full max-w-[280px] h-4 bg-[#1a2b42] border-2 border-[#3d210f] rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#3184e8] via-[#66ccff] to-[#b8ebff] transition-all duration-200"
                style={{ width: `${loadProgress}%` }}
              />
            </div>
            <div className="text-xs text-[#5e3414] max-w-[320px]">
              {loadProgress < 100
                ? 'Preparing well bucket & pre-game video hook...'
                : 'Water & Farm Bucks saved to SQLite! Full mini-game gameplay arrives in M4.'}
            </div>
            <button
              type="button"
              data-testid="well-back-btn"
              onClick={() => setLoadingGame(null)}
              className="zone-chip active pixel-font px-3 py-1.5 font-bold mt-1"
            >
              ← Back to Mini-Games
            </button>
          </div>
        ) : (
          <div className="wood-inner p-2.5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MINIGAME_THUMBS.map((game) => (
              <button
                key={game.id}
                type="button"
                data-testid={`well-thumb-${game.id}`}
                onClick={() => {
                  if (
                    game.id === 'crow_scare' ||
                    game.id === 'whack_a_mole' ||
                    game.id === 'farm_memory' ||
                    game.id === 'crop_crush'
                  ) {
                    setLoadingGame(null);
                    setActiveGameId(game.id);
                  } else {
                    setLoadingGame(game);
                  }
                }}
                className="group text-left rounded-lg border-2 border-[#6b3a1b] bg-[#faebd0] hover:bg-[#fff6e3] overflow-hidden shadow transition-transform hover:-translate-y-0.5 cursor-pointer flex flex-col"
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
                  <span className="zone-chip active pixel-font text-[9px] px-2 py-1 font-bold">
                    ▶ Play
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
