import { useCallback, useEffect, useRef, useState } from 'react';
import type { MinigameRewardResult } from '../crowShooter/CrowShooterGame.js';
import {
  MOLE_COUNTDOWN_S,
  MOLE_ROUND_DURATION_S,
} from './whackAMoleLogic.js';
import { WhackAMoleScene, type WhackAMolePhase } from './WhackAMoleScene.js';
import { WhackAMoleSound } from './WhackAMoleSound.js';

interface WhackAMoleGameProps {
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
  isGolden: boolean;
}

const BEST_SCORE_KEY = 'valleyyield:whack_a_mole_best';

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

export function WhackAMoleGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: WhackAMoleGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WhackAMoleScene | null>(null);
  const soundRef = useRef<WhackAMoleSound | null>(null);

  const [phase, setPhase] = useState<WhackAMolePhase>('countdown');
  const [countdownDisplay, setCountdownDisplay] = useState<string>('3');
  const [timeLeftS, setTimeLeftS] = useState<number>(MOLE_ROUND_DURATION_S);
  const [score, setScore] = useState<number>(0);
  const [whackedCount, setWhackedCount] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [bestCombo, setBestCombo] = useState<number>(0);
  const [swingsCount, setSwingsCount] = useState<number>(0);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());
  const [muted, setMuted] = useState<boolean>(false);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [rewardPending, setRewardPending] = useState<boolean>(false);

  const phaseRef = useRef<WhackAMolePhase>('countdown');
  const scoreRef = useRef<number>(0);
  const roundSubmittedRef = useRef<boolean>(false);
  const popupIdRef = useRef<number>(1);
  const onFinishRoundRef = useRef(onFinishRound);
  onFinishRoundRef.current = onFinishRound;

  const pushPopup = useCallback(
    (xPct: number, yPct: number, text: string, isGolden: boolean) => {
      const id = popupIdRef.current++;
      setPopups((prev) => [...prev.slice(-6), { id, xPct, yPct, text, isGolden }]);
      window.setTimeout(() => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      }, 800);
    },
    [],
  );

  // Mount Three.js 3D garden bed + 2.5D sticker moles + 3D hammer cursor
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const sound = new WhackAMoleSound();
    soundRef.current = sound;

    const moleScene = new WhackAMoleScene(container, {
      onScoreChange: (nextScore, nextWhacked, nextCombo) => {
        scoreRef.current = nextScore;
        setScore(nextScore);
        setWhackedCount(nextWhacked);
        setCombo(nextCombo);
        setBestCombo((prev) => Math.max(prev, nextCombo));
      },
      onDifficultyChange: (nextSpeed) => {
        setSpeedMultiplier(nextSpeed);
      },
      onMolePop: () => {
        sound.playMolePop();
      },
    });
    sceneRef.current = moleScene;

    return () => {
      moleScene.dispose();
      sceneRef.current = null;
      sound.dispose();
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (soundRef.current) {
      soundRef.current.muted = muted;
    }
  }, [muted]);

  // Countdown + 30-second game loop
  const [roundNonce, setRoundNonce] = useState(0);

  useEffect(() => {
    phaseRef.current = 'countdown';
    setPhase('countdown');
    setCountdownDisplay('3');
    setTimeLeftS(MOLE_ROUND_DURATION_S);
    setSpeedMultiplier(1);
    roundSubmittedRef.current = false;
    setReward(null);
    setRewardPending(false);

    sceneRef.current?.setPhase('countdown');

    let countdownStep = MOLE_COUNTDOWN_S;
    soundRef.current?.playCountdownBeep(false);

    const countdownInterval = window.setInterval(() => {
      countdownStep -= 1;
      if (countdownStep > 0) {
        setCountdownDisplay(String(countdownStep));
        soundRef.current?.playCountdownBeep(false);
      } else {
        window.clearInterval(countdownInterval);
        setCountdownDisplay('WHACK!');
        soundRef.current?.playCountdownBeep(true);
        phaseRef.current = 'playing';
        setPhase('playing');
        sceneRef.current?.setPhase('playing');
      }
    }, 900);

    return () => {
      window.clearInterval(countdownInterval);
    };
  }, [roundNonce]);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();
    let roundRemaining = MOLE_ROUND_DURATION_S;

    const frame = (nowMs: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (phaseRef.current === 'playing') {
        roundRemaining = Math.max(0, roundRemaining - dt);
        setTimeLeftS(roundRemaining);

        if (roundRemaining <= 0 && !roundSubmittedRef.current) {
          roundSubmittedRef.current = true;
          phaseRef.current = 'finished';
          setPhase('finished');
          sceneRef.current?.setPhase('finished');
          soundRef.current?.playRoundEnd();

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
      xPct,
      yPct,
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

      setSwingsCount((s) => s + 1);
      soundRef.current?.playHammerSwing();

      const res = sceneRef.current?.whackAtNdc(coords.ndcX, coords.ndcY);
      if (res?.hit) {
        soundRef.current?.playMoleBonk(res.isGolden, res.combo);
        const label = res.isGolden
          ? `+${res.points} GOLDEN!`
          : res.combo >= 3
            ? `+${res.points} BONK! x${res.combo}`
            : '+1 BONK!';
        pushPopup(res.screenX, res.screenY, label, res.isGolden);
      } else {
        soundRef.current?.playMissThud();
      }
    },
    [pointerToNdc, pushPopup],
  );

  const handlePlayAgain = useCallback(async () => {
    if (onStartNewRound) {
      const ok = await onStartNewRound();
      if (!ok) return;
    }
    scoreRef.current = 0;
    setScore(0);
    setWhackedCount(0);
    setCombo(0);
    setBestCombo(0);
    setSwingsCount(0);
    setSpeedMultiplier(1);
    setPopups([]);
    sceneRef.current?.reset();
    setRoundNonce((n) => n + 1);
  }, [onStartNewRound]);

  const accuracy = swingsCount > 0 ? Math.round((whackedCount / swingsCount) * 100) : 0;

  return (
    <div
      data-testid="whack-a-mole-game"
      className="flex flex-col gap-2 w-full select-none"
    >
      {/* Top Wooden Arcade HUD Strip */}
      <div className="rounded-md bg-[#2a170b] border-2 border-[#6b3a1b] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[#fff3dc]">
        <div className="flex items-center gap-3">
          <div
            data-testid="mole-timer"
            className={`pixel-font text-xs sm:text-sm font-bold px-2 py-0.5 rounded border ${
              timeLeftS <= 5 && phase === 'playing'
                ? 'bg-[#8c1d18] border-[#ff8b80] text-[#ffe4e0] animate-pulse'
                : 'bg-[#193d6e] border-[#7dc7ff] text-[#dff4ff]'
            }`}
          >
            ⏱ {timeLeftS.toFixed(1)}s
          </div>
          <div
            data-testid="mole-score"
            className="pixel-font text-xs sm:text-sm font-bold text-[#ffd54f]"
          >
            SCORE: {score}
          </div>
          <div className="pixel-font text-[11px] sm:text-xs font-bold text-[#d4a574]">
            🐹 {whackedCount}
          </div>
          {combo >= 2 && (
            <div className="pixel-font text-[10px] sm:text-xs font-bold px-1.5 py-0.5 rounded bg-[#a85515] border border-[#ffd54f] text-[#fff6cc]">
              x{combo} COMBO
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
            data-testid="mole-exit-btn"
            onClick={onBackToWell}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ← Well
          </button>
        </div>
      </div>

      {/* Interactive 3D Garden + 2.5D Sticker Moles + 3D Hammer Cursor Arena */}
      <div
        ref={arenaRef}
        data-testid="mole-arena"
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        className={`relative w-full h-[54vh] min-h-[320px] max-h-[520px] rounded-lg overflow-hidden border-3 border-[#3d210f] bg-[#82cdf7] shadow-inner touch-none ${
          phase === 'playing' ? 'cursor-none' : 'cursor-default'
        }`}
      >
        {/* Three.js 3D Canvas Mount */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Floating Comic Hit Popups */}
        {popups.map((p) => (
          <div
            key={p.id}
            className={`pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 pixel-font font-bold drop-shadow-[0_2px_0_#121010] animate-bounce ${
              p.isGolden ? 'text-sm sm:text-base text-[#ffe047]' : 'text-xs sm:text-sm text-[#fff3b0]'
            }`}
            style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
          >
            {p.text}
          </div>
        ))}

        {/* Bottom-Left Speed Ramp Indicator */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 rounded-lg bg-[#211209]/85 border-2 border-[#a86c32] px-2.5 py-1.5 text-[#fff3dc] flex items-center gap-2 shadow-lg">
          <span className="pixel-font text-[10px] font-bold text-[#ffd54f]">
            SPEED {speedMultiplier.toFixed(1)}×
          </span>
          <div className="w-16 h-2 rounded-full bg-[#3d210f] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#7dff7a] via-[#ffd54f] to-[#ff5c4d] transition-all duration-150"
              style={{
                width: `${Math.min(100, Math.max(8, ((speedMultiplier - 1) / 1.35) * 100))}%`,
              }}
            />
          </div>
        </div>

        {/* 3-2-1 Countdown Overlay */}
        {phase === 'countdown' && (
          <div
            data-testid="mole-countdown-overlay"
            className="pointer-events-none absolute inset-0 z-30 bg-black/35 flex flex-col items-center justify-center gap-2 text-center p-4"
          >
            <div className="pixel-font text-5xl sm:text-6xl font-bold text-[#ffe066] drop-shadow-[0_4px_0_#3d210f] animate-bounce">
              {countdownDisplay}
            </div>
            <div className="rounded-md bg-[#2a170b]/90 border-2 border-[#e8be82] px-3 py-1.5 text-xs sm:text-sm text-[#fff6e3] font-semibold max-w-[380px]">
              Whack moles on the head with your 3D hammer! Golden moles ={' '}
              <span className="text-[#ffd54f] font-bold">+2 pts</span> • Speed ramps up!
            </div>
          </div>
        )}

        {/* End-of-Round Scoreboard */}
        {phase === 'finished' && (
          <div
            data-testid="mole-scoreboard"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black/60 flex items-center justify-center p-3"
          >
            <div className="wood-panel w-full max-w-[360px] p-3.5 flex flex-col gap-2.5 text-[#3d210f] text-center">
              <div className="pixel-font text-sm sm:text-base font-bold text-[#2a170b]">
                🔨 TIME&apos;S UP! ROUND COMPLETE
              </div>

              <div className="wood-inner p-2.5 grid grid-cols-2 gap-2 text-left">
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">TOTAL SCORE</div>
                  <div
                    data-testid="mole-final-score"
                    className="pixel-font text-lg font-bold text-[#3d210f]"
                  >
                    {score}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">MOLES WHACKED</div>
                  <div className="pixel-font text-lg font-bold text-[#8c4a1d]">
                    {whackedCount}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">ACCURACY</div>
                  <div className="pixel-font text-sm font-bold text-[#3d210f]">
                    {accuracy}%
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">COMBO / BEST</div>
                  <div className="pixel-font text-sm font-bold text-[#2f7d22]">
                    x{bestCombo} / {bestScore}
                  </div>
                </div>
              </div>

              <div className="rounded-md bg-[#193d6e] border-2 border-[#7dc7ff] px-3 py-2 text-[#eef8ff]">
                {rewardPending ? (
                  <div className="pixel-font text-[11px]">Crediting Well Water...</div>
                ) : reward ? (
                  <div data-testid="mole-reward-banner" className="pixel-font text-xs font-bold">
                    +{reward.waterGained.toFixed(2)} W &amp; +{reward.bucksGained} B CREDITED!
                  </div>
                ) : (
                  <div className="pixel-font text-[11px]">Score recorded!</div>
                )}
              </div>

              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  type="button"
                  data-testid="mole-play-again-btn"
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
                  data-testid="mole-back-well-btn"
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
