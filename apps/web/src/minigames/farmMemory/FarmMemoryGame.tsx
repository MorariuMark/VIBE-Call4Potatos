import { useCallback, useEffect, useRef, useState } from 'react';
import type { MinigameRewardResult } from '../crowShooter/CrowShooterGame.js';
import {
  MEMORY_COUNTDOWN_S,
  MEMORY_PAIR_COUNT,
  MEMORY_ROUND_DURATION_S,
  computeMatchPoints,
} from './farmMemoryLogic.js';
import { FarmMemoryScene, type FarmMemoryPhase } from './FarmMemoryScene.js';
import { FarmMemorySound } from './FarmMemorySound.js';

interface FarmMemoryGameProps {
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
  isMatch: boolean;
}

const BEST_SCORE_KEY = 'valleyyield:farm_memory_best';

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

export function FarmMemoryGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: FarmMemoryGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FarmMemoryScene | null>(null);
  const soundRef = useRef<FarmMemorySound | null>(null);

  const [phase, setPhase] = useState<FarmMemoryPhase>('countdown');
  const [countdownDisplay, setCountdownDisplay] = useState<string>('3');
  const [timeLeftS, setTimeLeftS] = useState<number>(MEMORY_ROUND_DURATION_S);
  const [score, setScore] = useState<number>(0);
  const [matchedPairs, setMatchedPairs] = useState<number>(0);
  const [moves, setMoves] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [clearedAll, setClearedAll] = useState<boolean>(false);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());
  const [muted, setMuted] = useState<boolean>(false);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [rewardPending, setRewardPending] = useState<boolean>(false);

  const phaseRef = useRef<FarmMemoryPhase>('countdown');
  const scoreRef = useRef<number>(0);
  const timeLeftRef = useRef<number>(MEMORY_ROUND_DURATION_S);
  const roundSubmittedRef = useRef<boolean>(false);
  const popupIdRef = useRef<number>(1);
  const onFinishRoundRef = useRef(onFinishRound);
  onFinishRoundRef.current = onFinishRound;

  const pushPopup = useCallback(
    (xPct: number, yPct: number, text: string, isMatch: boolean) => {
      const id = popupIdRef.current++;
      setPopups((prev) => [...prev.slice(-5), { id, xPct, yPct, text, isMatch }]);
      window.setTimeout(() => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      }, 850);
    },
    [],
  );

  const finishRound = useCallback((didClearAll: boolean) => {
    if (roundSubmittedRef.current) return;
    roundSubmittedRef.current = true;
    phaseRef.current = 'finished';
    setPhase('finished');
    setClearedAll(didClearAll);
    sceneRef.current?.setPhase('finished');
    soundRef.current?.playRoundEnd(didClearAll);

    const finalScore = scoreRef.current;
    setBestScore(saveBestScore(finalScore));
    setRewardPending(true);

    void Promise.resolve(onFinishRoundRef.current(finalScore))
      .then((res) => {
        if (res) setReward(res);
      })
      .finally(() => {
        setRewardPending(false);
      });
  }, []);

  const finishRoundRef = useRef(finishRound);
  finishRoundRef.current = finishRound;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const sound = new FarmMemorySound();
    soundRef.current = sound;

    const memoryScene = new FarmMemoryScene(container, {
      onCardFlipped: () => {
        sound.playCardFlip();
      },
      onMoveCountChange: (nextMoves) => {
        setMoves(nextMoves);
      },
      onPairMatched: (_kind, label, nextMatchedPairs, nextStreak, screenX, screenY) => {
        const isAllClear = nextMatchedPairs >= MEMORY_PAIR_COUNT;
        const pts = computeMatchPoints(nextStreak, isAllClear, timeLeftRef.current);
        scoreRef.current += pts.totalAwarded;
        setScore(scoreRef.current);
        setMatchedPairs(nextMatchedPairs);
        setStreak(nextStreak);
        setBestStreak((prev) => Math.max(prev, nextStreak));

        sound.playMatchSuccess(nextStreak);

        const popupText = isAllClear
          ? `${label.toUpperCase()}! +${pts.pairPoints} (+${pts.clearBonus} TIME)`
          : nextStreak >= 2
            ? `${label.toUpperCase()}! +${pts.pairPoints} x${nextStreak}`
            : `${label.toUpperCase()}! +${pts.pairPoints}`;
        pushPopup(screenX, screenY, popupText, true);

        if (isAllClear) {
          window.setTimeout(() => {
            finishRoundRef.current(true);
          }, 420);
        }
      },
      onMismatch: (screenX, screenY) => {
        setStreak(0);
        sound.playMismatch();
        pushPopup(screenX, screenY, 'NO MATCH', false);
      },
    });
    sceneRef.current = memoryScene;

    return () => {
      memoryScene.dispose();
      sceneRef.current = null;
      sound.dispose();
      soundRef.current = null;
    };
  }, [pushPopup]);

  useEffect(() => {
    if (soundRef.current) {
      soundRef.current.muted = muted;
    }
  }, [muted]);

  const [roundNonce, setRoundNonce] = useState(0);

  useEffect(() => {
    phaseRef.current = 'countdown';
    setPhase('countdown');
    setCountdownDisplay('3');
    timeLeftRef.current = MEMORY_ROUND_DURATION_S;
    setTimeLeftS(MEMORY_ROUND_DURATION_S);
    setClearedAll(false);
    roundSubmittedRef.current = false;
    setReward(null);
    setRewardPending(false);

    sceneRef.current?.setPhase('countdown');

    let countdownStep = MEMORY_COUNTDOWN_S;
    soundRef.current?.playCountdownBeep(false);

    const countdownInterval = window.setInterval(() => {
      countdownStep -= 1;
      if (countdownStep > 0) {
        setCountdownDisplay(String(countdownStep));
        soundRef.current?.playCountdownBeep(false);
      } else {
        window.clearInterval(countdownInterval);
        setCountdownDisplay('MATCH!');
        soundRef.current?.playCountdownBeep(true);
        phaseRef.current = 'playing';
        setPhase('playing');
        sceneRef.current?.setPhase('playing');
      }
    }, 850);

    return () => {
      window.clearInterval(countdownInterval);
    };
  }, [roundNonce]);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();
    let roundRemaining = MEMORY_ROUND_DURATION_S;

    const frame = (nowMs: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (phaseRef.current === 'playing') {
        roundRemaining = Math.max(0, roundRemaining - dt);
        timeLeftRef.current = roundRemaining;
        setTimeLeftS(roundRemaining);

        if (roundRemaining <= 0 && !roundSubmittedRef.current) {
          finishRoundRef.current(false);
        }
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [roundNonce]);

  const pointerToNdc = useCallback((clientX: number, clientY: number) => {
    const arena = arenaRef.current;
    if (!arena) return null;
    const rect = arena.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return {
      ndcX: (xPct / 100) * 2 - 1,
      ndcY: -((yPct / 100) * 2 - 1),
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const coords = pointerToNdc(e.clientX, e.clientY);
      if (!coords) return;
      sceneRef.current?.setCursorNdc(coords.ndcX, coords.ndcY);
    },
    [pointerToNdc],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const coords = pointerToNdc(e.clientX, e.clientY);
      if (!coords || phaseRef.current !== 'playing') return;
      sceneRef.current?.clickAtNdc(coords.ndcX, coords.ndcY);
    },
    [pointerToNdc],
  );

  const handlePlayAgain = useCallback(async () => {
    if (onStartNewRound) {
      const ok = await onStartNewRound();
      if (!ok) return;
    }
    scoreRef.current = 0;
    setScore(0);
    setMatchedPairs(0);
    setMoves(0);
    setStreak(0);
    setBestStreak(0);
    setClearedAll(false);
    setPopups([]);
    sceneRef.current?.reset();
    setRoundNonce((n) => n + 1);
  }, [onStartNewRound]);

  const accuracy = moves > 0 ? Math.min(100, Math.round((matchedPairs / moves) * 100)) : 0;

  return (
    <div data-testid="farm-memory-game" className="flex flex-col gap-2 w-full select-none">
      {/* Top Wooden Arcade HUD Strip */}
      <div className="rounded-md bg-[#2a170b] border-2 border-[#6b3a1b] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[#fff3dc]">
        <div className="flex items-center gap-3">
          <div
            data-testid="memory-timer"
            className={`pixel-font text-xs sm:text-sm font-bold px-2 py-0.5 rounded border ${
              timeLeftS <= 8 && phase === 'playing'
                ? 'bg-[#8c1d18] border-[#ff8b80] text-[#ffe4e0] animate-pulse'
                : 'bg-[#193d6e] border-[#7dc7ff] text-[#dff4ff]'
            }`}
          >
            ⏱ {timeLeftS.toFixed(1)}s
          </div>
          <div
            data-testid="memory-score"
            className="pixel-font text-xs sm:text-sm font-bold text-[#ffd54f]"
          >
            SCORE: {score}
          </div>
          <div
            data-testid="memory-pairs"
            className="pixel-font text-[11px] sm:text-xs font-bold text-[#a6f28a]"
          >
            🃏 {matchedPairs}/{MEMORY_PAIR_COUNT}
          </div>
          {streak >= 2 && (
            <div className="pixel-font text-[10px] sm:text-xs font-bold px-1.5 py-0.5 rounded bg-[#a85515] border border-[#ffd54f] text-[#fff6cc]">
              x{streak} STREAK
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="zone-chip pixel-font px-2 py-1 font-bold"
            title={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            data-testid="memory-exit-btn"
            onClick={onBackToWell}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ← Well
          </button>
        </div>
      </div>

      {/* Interactive 3D Wooden Table + 2D Illustrated Farm Cards */}
      <div
        ref={arenaRef}
        data-testid="memory-arena"
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        className="relative w-full h-[54vh] min-h-[320px] max-h-[520px] rounded-lg overflow-hidden border-3 border-[#3d210f] bg-[#82cdf7] shadow-inner touch-none cursor-pointer"
      >
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Floating Match / Mismatch Popups */}
        {popups.map((p) => (
          <div
            key={p.id}
            className={`pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 pixel-font font-bold drop-shadow-[0_2px_0_#121010] animate-bounce ${
              p.isMatch ? 'text-xs sm:text-sm text-[#ffe047]' : 'text-xs text-[#ff9d94]'
            }`}
            style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
          >
            {p.text}
          </div>
        ))}

        {/* Bottom-Left Moves Pill */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 rounded-lg bg-[#211209]/85 border-2 border-[#a86c32] px-2.5 py-1 text-[#fff3dc] flex items-center gap-2 shadow-lg">
          <span className="pixel-font text-[10px] font-bold text-[#ffd54f]">
            MOVES: {moves}
          </span>
        </div>

        {/* 3-2-1 Countdown Overlay */}
        {phase === 'countdown' && (
          <div
            data-testid="memory-countdown-overlay"
            className="pointer-events-none absolute inset-0 z-30 bg-black/35 flex flex-col items-center justify-center gap-2 text-center p-4"
          >
            <div className="pixel-font text-5xl sm:text-6xl font-bold text-[#ffe066] drop-shadow-[0_4px_0_#3d210f] animate-bounce">
              {countdownDisplay}
            </div>
            <div className="rounded-md bg-[#2a170b]/90 border-2 border-[#e8be82] px-3 py-1.5 text-xs sm:text-sm text-[#fff6e3] font-semibold max-w-[390px]">
              Flip cards on the 3D barn table &amp; match all{' '}
              <span className="text-[#ffd54f] font-bold">6 farm pairs</span>! Streaks &amp; fast
              clears earn bonus points.
            </div>
          </div>
        )}

        {/* End-of-Round Scoreboard */}
        {phase === 'finished' && (
          <div
            data-testid="memory-scoreboard"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black/60 flex items-center justify-center p-3"
          >
            <div className="wood-panel w-full max-w-[360px] p-3.5 flex flex-col gap-2.5 text-[#3d210f] text-center">
              <div className="pixel-font text-sm sm:text-base font-bold text-[#2a170b]">
                {clearedAll ? '🌾 ALL PAIRS MATCHED!' : "⏱ TIME'S UP! ROUND COMPLETE"}
              </div>

              <div className="wood-inner p-2.5 grid grid-cols-2 gap-2 text-left">
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">TOTAL SCORE</div>
                  <div
                    data-testid="memory-final-score"
                    className="pixel-font text-lg font-bold text-[#3d210f]"
                  >
                    {score}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">PAIRS FOUND</div>
                  <div className="pixel-font text-lg font-bold text-[#2f7d22]">
                    {matchedPairs}/{MEMORY_PAIR_COUNT}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">ACCURACY</div>
                  <div className="pixel-font text-sm font-bold text-[#3d210f]">
                    {accuracy}% ({moves}m)
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">STREAK / BEST</div>
                  <div className="pixel-font text-sm font-bold text-[#8c4a1d]">
                    x{bestStreak} / {bestScore}
                  </div>
                </div>
              </div>

              <div className="rounded-md bg-[#193d6e] border-2 border-[#7dc7ff] px-3 py-2 text-[#eef8ff]">
                {rewardPending ? (
                  <div className="pixel-font text-[11px]">Crediting Well Water...</div>
                ) : reward ? (
                  <div data-testid="memory-reward-banner" className="pixel-font text-xs font-bold">
                    +{reward.waterGained.toFixed(2)} W &amp; +{reward.bucksGained} B CREDITED!
                  </div>
                ) : (
                  <div className="pixel-font text-[11px]">Score recorded!</div>
                )}
              </div>

              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  type="button"
                  data-testid="memory-play-again-btn"
                  disabled={capReached || cooldownSeconds > 0 || rewardPending}
                  onClick={() => void handlePlayAgain()}
                  className={`zone-chip pixel-font px-3 py-1.5 text-[10.5px] font-bold ${
                    capReached || cooldownSeconds > 0 || rewardPending
                      ? 'opacity-50 cursor-not-allowed'
                      : 'active'
                  }`}
                >
                  {capReached
                    ? 'Cap Reached'
                    : cooldownSeconds > 0
                      ? `Wait ${cooldownSeconds}s`
                      : '↻ Play Again'}
                </button>
                <button
                  type="button"
                  data-testid="memory-back-well-btn"
                  onClick={onBackToWell}
                  className="zone-chip pixel-font px-3 py-1.5 text-[10.5px] font-bold"
                >
                  ← Back to Well
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
