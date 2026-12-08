import { useCallback, useEffect, useRef, useState } from 'react';
import type { MinigameRewardResult } from '../crowShooter/CrowShooterGame.js';
import {
  CROP_CRUSH_ENVIRONMENTS,
  type CropCrushEnvironmentId,
} from './cropCrushEnvironments.js';
import {
  CROP_CRUSH_COUNTDOWN_S,
  CROP_CRUSH_ROUND_DURATION_S,
} from './cropCrushLogic.js';
import { CropCrushScene, type CropCrushPhase } from './CropCrushScene.js';
import { CropCrushSound } from './CropCrushSound.js';

interface CropCrushGameProps {
  onBackToWell: () => void;
  onFinishRound: (score: number) => Promise<MinigameRewardResult | null> | void;
  onStartNewRound?: () => Promise<boolean>;
  cooldownSeconds?: number;
  capReached?: boolean;
}

interface FloatingPopup {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  isCombo: boolean;
}

const BEST_SCORE_KEY = 'valleyyield:crop_crush_best';

function pickRandomEnv(): CropCrushEnvironmentId {
  const idx = Math.floor(Math.random() * CROP_CRUSH_ENVIRONMENTS.length);
  return CROP_CRUSH_ENVIRONMENTS[idx]?.id ?? 'meadow';
}

function getComboCallout(combo: number, matchedCount: number): string | null {
  if (combo >= 4) return 'HARVEST FEVER!';
  if (combo === 3) return 'DELICIOUS!';
  if (combo === 2) return 'CRUNCHY!';
  if (matchedCount >= 4) return 'TASTY!';
  return null;
}

function readBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): number {
  const prev = readBestScore();
  const next = Math.max(prev, score);
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function CropCrushGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: CropCrushGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CropCrushScene | null>(null);
  const soundRef = useRef<CropCrushSound | null>(null);

  const [envId, setEnvId] = useState<CropCrushEnvironmentId>(() => pickRandomEnv());
  const [phase, setPhase] = useState<CropCrushPhase>('countdown');
  const [countdownDisplay, setCountdownDisplay] = useState<string>(String(CROP_CRUSH_COUNTDOWN_S));
  const [timeLeftS, setTimeLeftS] = useState<number>(CROP_CRUSH_ROUND_DURATION_S);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [bestCombo, setBestCombo] = useState<number>(1);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());
  const [muted, setMuted] = useState<boolean>(false);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [callout, setCallout] = useState<string | null>(null);
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [claiming, setClaiming] = useState<boolean>(false);
  const [roundKey, setRoundKey] = useState<number>(0);

  const popupIdRef = useRef(1);
  const calloutTimerRef = useRef<number | null>(null);

  const spawnPopup = useCallback((xPct: number, yPct: number, text: string, isCombo: boolean) => {
    const id = popupIdRef.current++;
    setPopups((prev) => [...prev.slice(-6), { id, xPct, yPct, text, isCombo }]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 800);
  }, []);

  const triggerCallout = useCallback((text: string) => {
    setCallout(text);
    if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
    calloutTimerRef.current = window.setTimeout(() => {
      setCallout(null);
    }, 850);
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const sound = new CropCrushSound();
    sound.setMuted(muted);
    soundRef.current = sound;

    setPhase('countdown');
    setCountdownDisplay(String(CROP_CRUSH_COUNTDOWN_S));
    setTimeLeftS(CROP_CRUSH_ROUND_DURATION_S);
    setScore(0);
    setCombo(1);
    setBestCombo(1);
    setCallout(null);
    setReward(null);
    setClaiming(false);

    const scene = new CropCrushScene(
      mount,
      {
        onPhaseChange: (nextPhase) => {
          setPhase(nextPhase);
          if (nextPhase === 'playing') {
            sound.playCountdown(true);
          }
        },
        onCountdownTick: (val) => {
          if (val > 0) {
            setCountdownDisplay(String(val));
            sound.playCountdown(false);
          } else {
            setCountdownDisplay('GO!');
          }
        },
        onTimeUpdate: (t) => setTimeLeftS(t),
        onScoreChange: (newScore, c, bestC) => {
          setScore(newScore);
          setCombo(c);
          setBestCombo(bestC);
        },
        onSelectTile: () => sound.playSelect(),
        onSwapTile: () => sound.playSwap(),
        onInvalidSwap: () => sound.playInvalid(),
        onLineBlast: () => sound.playLineBlast(),
        onBombBlast: () => sound.playBomb(),
        onLand: () => sound.playLand(),
        onMatch: (c, pts, matchedCount, pos) => {
          sound.playMatch(c);
          const label = c > 1 ? `x${c} +${pts}` : `+${pts}`;
          spawnPopup(pos.xPct, pos.yPct, label, c > 1);
          const banner = getComboCallout(c, matchedCount);
          if (banner) triggerCallout(banner);
        },
        onReshuffle: () => {
          spawnPopup(50, 50, 'RESHUFFLE!', true);
        },
        onFinish: async (finalScore) => {
          sound.playFinish();
          const nextBest = saveBestScore(finalScore);
          setBestScore(nextBest);
          setClaiming(true);
          try {
            const res = await onFinishRound(finalScore);
            if (res) setReward(res);
          } finally {
            setClaiming(false);
          }
        },
      },
      envId,
    );
    sceneRef.current = scene;

    return () => {
      if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
      scene.dispose();
      sound.dispose();
      sceneRef.current = null;
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey]);

  const handleSelectEnv = (nextEnv: CropCrushEnvironmentId) => {
    setEnvId(nextEnv);
    sceneRef.current?.setEnvironment(nextEnv);
  };

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#2b170b] text-[#fff6e3] px-3 py-2 rounded-md border-2 border-[#1b0e06]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToWell}
            className="zone-chip pixel-font px-2 py-1 text-[11px]"
          >
            ← WELL
          </button>
          <div className="pixel-font text-xs">
            SCORE: <span className="text-[#ffd54f] font-bold">{score}</span>
          </div>
          <div className="pixel-font text-xs">
            COMBO: <span className="text-[#7ef29d] font-bold">x{combo}</span>
          </div>
        </div>

        {/* 3D Environment Switcher */}
        <div className="flex items-center gap-1" data-testid="crop-crush-env-switcher">
          {CROP_CRUSH_ENVIRONMENTS.map((env) => (
            <button
              key={env.id}
              type="button"
              data-testid={`crop-crush-env-${env.id}`}
              onClick={() => handleSelectEnv(env.id)}
              title={env.label}
              className={`zone-chip pixel-font px-2 py-1 text-[10px] ${
                envId === env.id ? 'active ring-1 ring-[#ffd54f]' : 'opacity-80 hover:opacity-100'
              }`}
            >
              {env.emoji} {env.id.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="pixel-font text-xs">
            TIME:{' '}
            <span className={timeLeftS <= 10 ? 'text-[#ff6b6b] font-bold' : 'text-[#8ce0ff] font-bold'}>
              {Math.ceil(timeLeftS)}s
            </span>
          </div>
          <button
            type="button"
            onClick={toggleMute}
            className="zone-chip pixel-font px-2 py-1 text-[11px]"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Top-Down 3D Viewport */}
      <div className="relative w-full h-[420px] sm:h-[470px] rounded-md overflow-hidden border-2 border-[#3d210f] bg-[#1a1a2e] select-none">
        <div ref={mountRef} className="w-full h-full cursor-pointer touch-none" />

        {/* Candy Crush Style Combo Callout Banner */}
        {callout && (
          <div className="pointer-events-none absolute inset-x-0 top-5 flex justify-center">
            <div className="pixel-font px-4 py-1.5 rounded-full bg-gradient-to-r from-[#ff4d6d] via-[#ffb703] to-[#ff4d6d] text-white text-base sm:text-xl font-bold tracking-wider border-2 border-white shadow-lg animate-bounce">
              {callout}
            </div>
          </div>
        )}

        {/* Floating Score Popups */}
        {popups.map((p) => (
          <div
            key={p.id}
            style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 pixel-font font-bold drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)] animate-bounce ${
              p.isCombo ? 'text-base sm:text-lg text-[#ffd700]' : 'text-sm text-white'
            }`}
          >
            {p.text}
          </div>
        ))}

        {/* Countdown Overlay */}
        {phase === 'countdown' && (
          <div className="pointer-events-none absolute inset-0 bg-black/45 flex flex-col items-center justify-center gap-2 text-white text-center px-4">
            <div className="pixel-font text-xs sm:text-sm text-[#ffe396]">
              DRAG OR TAP ADJACENT 3D VEGGIES TO CRUSH 3+!
            </div>
            <div className="text-[11px] text-[#d8f3dc]">
              Match 4 for Line Blaster • Match 5 or L/T for Harvest Bomb!
            </div>
            <div className="pixel-font text-5xl font-bold text-[#ffd54f] drop-shadow-lg mt-1">
              {countdownDisplay}
            </div>
          </div>
        )}

        {/* Finished Overlay */}
        {phase === 'finished' && (
          <div className="absolute inset-0 bg-black/65 flex items-center justify-center p-4">
            <div className="wood-panel max-w-xs w-full p-4 flex flex-col items-center gap-2.5 text-center text-[#3d210f]">
              <div className="pixel-font text-sm font-bold">HARVEST CRUSH COMPLETE!</div>
              <div className="text-xs">
                Final Score: <span className="font-bold text-[#8c2d23]">{score}</span> • Best Combo:{' '}
                <span className="font-bold">x{bestCombo}</span>
              </div>
              <div className="text-[11px] text-[#6b4226]">Personal Best: {bestScore}</div>
              {claiming && <div className="pixel-font text-xs text-[#1c4b82]">Claiming Water...</div>}
              {reward && (
                <div className="w-full rounded bg-[#e8f6ff] border border-[#7dc7ff] p-2 text-xs text-[#12335e]">
                  +{reward.waterGained.toFixed(2)} W &amp; +{reward.bucksGained} B Earned!
                </div>
              )}
              <div className="flex gap-2 mt-1">
                <button
                  type="button"
                  disabled={capReached || cooldownSeconds > 0 || claiming}
                  onClick={() => {
                    void (async () => {
                      if (onStartNewRound) {
                        const ok = await onStartNewRound();
                        if (!ok) return;
                      }
                      setEnvId(pickRandomEnv());
                      setRoundKey((k) => k + 1);
                    })();
                  }}
                  className={`pixel-btn pixel-font px-3 py-1.5 text-xs font-bold ${
                    capReached || cooldownSeconds > 0 || claiming
                      ? 'opacity-50 cursor-not-allowed'
                      : ''
                  }`}
                >
                  {capReached
                    ? 'CAP REACHED'
                    : cooldownSeconds > 0
                      ? `WAIT ${cooldownSeconds}s`
                      : 'PLAY AGAIN'}
                </button>
                <button
                  type="button"
                  onClick={onBackToWell}
                  className="zone-chip pixel-font px-3 py-1.5 text-xs font-bold"
                >
                  BACK TO WELL
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
