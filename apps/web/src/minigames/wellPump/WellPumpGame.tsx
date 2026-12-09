import { useEffect, useRef, useState } from 'react';
import type { MinigameRewardResult } from '../crowShooter/CrowShooterGame.js';
import {
  GOLDEN_CORE_MAX,
  GOLDEN_CORE_MIN,
  PUMP_ROUND_DURATION_S,
  SWEET_SPOT_MAX,
  SWEET_SPOT_MIN,
  createInitialWellPumpState,
  evaluatePumpStrike,
  stepPumpNeedle,
} from './wellPumpLogic.js';

interface WellPumpGameProps {
  onBackToWell: () => void;
  onFinishRound: (score: number) => Promise<MinigameRewardResult | null> | void;
  onStartNewRound?: () => Promise<boolean>;
  cooldownSeconds?: number;
  capReached?: boolean;
}

export function WellPumpGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: WellPumpGameProps) {
  const stateRef = useRef(createInitialWellPumpState());
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinishRound);
  onFinishRef.current = onFinishRound;

  const [uiState, setUiState] = useState(stateRef.current);
  const [phase, setPhase] = useState<'playing' | 'ended'>('playing');
  const [feedback, setFeedback] = useState<string>('Hit PUMP! inside the green zone (or press Space)');
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [pending, setPending] = useState(false);

  const resetAndPlay = () => {
    stateRef.current = createInitialWellPumpState();
    finishedRef.current = false;
    setUiState(stateRef.current);
    setFeedback('Hit PUMP! inside the green zone (or press Space)');
    setReward(null);
    setPending(false);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const next = stepPumpNeedle(stateRef.current, dt);
      stateRef.current = next;
      setUiState(next);

      if (next.elapsedSec >= PUMP_ROUND_DURATION_S && !finishedRef.current) {
        finishedRef.current = true;
        setPhase('ended');
        setPending(true);
        Promise.resolve(onFinishRef.current(next.score))
          .then((res) => {
            if (res) setReward(res);
          })
          .finally(() => setPending(false));
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  const handlePump = () => {
    if (phase !== 'playing') return;
    const res = evaluatePumpStrike(stateRef.current);
    stateRef.current = res.next;
    setUiState(res.next);
    if (res.grade === 'perfect') {
      setFeedback('✨ PERFECT PRESSURE! (+3)');
    } else if (res.grade === 'good') {
      setFeedback('💧 GOOD PUMP! (+2)');
    } else {
      setFeedback('💨 Missed sweet spot! (0)');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && phase === 'playing') {
        e.preventDefault();
        handlePump();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  const timeLeft = Math.max(0, Math.ceil(PUMP_ROUND_DURATION_S - uiState.elapsedSec));

  return (
    <div data-testid="well-pump-game" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2">
          <span className="pixel-font px-2 py-1 rounded bg-[#e0f2fe] border border-[#0284c7] text-[#075985]">
            ⏱ {timeLeft}s
          </span>
          <span className="pixel-font px-2 py-1 rounded bg-[#faebd0] border border-[#b57a42]">
            Score: {uiState.score}
          </span>
          <span className="pixel-font px-2 py-1 rounded bg-[#fef08a] border border-[#ca8a04] text-[#854d0e]">
            Streak: {uiState.streak}
          </span>
        </div>
        <button
          type="button"
          onClick={onBackToWell}
          className="zone-chip pixel-font px-2.5 py-1 font-bold"
        >
          ← Back
        </button>
      </div>

      <div className="relative rounded-lg border-2 border-[#122d52] bg-gradient-to-b from-[#17355e] to-[#234d85] p-5 flex flex-col items-center gap-4 text-[#eef8ff]">
        <div className="text-4xl">⛲</div>
        <div className="pixel-font text-xs text-center text-[#ffe680]">{feedback}</div>

        {/* Oscillating Pressure Meter */}
        <div className="relative w-full max-w-[420px] h-10 rounded-full border-2 border-[#0c1d36] bg-[#0f2340] overflow-hidden shadow-inner">
          {/* Good green zone */}
          <div
            style={{
              left: `${SWEET_SPOT_MIN}%`,
              width: `${SWEET_SPOT_MAX - SWEET_SPOT_MIN}%`,
            }}
            className="absolute inset-y-0 bg-[#22c55e]/60"
          />
          {/* Perfect golden core */}
          <div
            style={{
              left: `${GOLDEN_CORE_MIN}%`,
              width: `${GOLDEN_CORE_MAX - GOLDEN_CORE_MIN}%`,
            }}
            className="absolute inset-y-0 bg-[#facc15]/85"
          />
          {/* Needle */}
          <div
            style={{ left: `${uiState.needlePct}%` }}
            className="absolute inset-y-0 w-2 -translate-x-1/2 bg-white border border-[#122d52] shadow"
          />
        </div>

        <button
          type="button"
          data-testid="well-pump-tap-btn"
          disabled={phase !== 'playing'}
          onClick={handlePump}
          className="zone-chip active pixel-font px-8 py-3 text-sm font-bold shadow-lg active:scale-95 transition-transform"
        >
          🚰 PUMP WATER!
        </button>

        {phase === 'ended' && (
          <div className="absolute inset-0 bg-black/65 flex items-center justify-center p-4 rounded-lg">
            <div className="wood-panel p-4 max-w-[360px] w-full flex flex-col items-center text-center gap-2.5 text-[#3d210f]">
              <div className="pixel-font text-sm font-bold">🚰 WELL PUMP COMPLETE!</div>
              <div className="text-xs">
                Score: <strong>{uiState.score}</strong> ({uiState.perfectHits} Perfect,{' '}
                {uiState.goodHits} Good)
              </div>
              {pending ? (
                <div className="text-xs font-bold text-[#2864b8]">Verifying server reward...</div>
              ) : reward ? (
                <div className="wood-inner px-3 py-2 text-xs font-bold text-[#1f5e16]">
                  +{reward.waterGained.toFixed(2)} Backed Water • +{reward.bucksGained} B
                </div>
              ) : null}
              <div className="flex flex-wrap justify-center gap-2 mt-1">
                {onStartNewRound && !capReached && cooldownSeconds === 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onStartNewRound();
                      if (ok) resetAndPlay();
                    }}
                    className="zone-chip active pixel-font px-3 py-1.5 text-xs font-bold"
                  >
                    ↻ Play Again
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBackToWell}
                  className="zone-chip pixel-font px-3 py-1.5 text-xs font-bold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
