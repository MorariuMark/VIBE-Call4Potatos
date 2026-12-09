import { useEffect, useRef, useState } from 'react';
import type { MinigameRewardResult } from '../crowShooter/CrowShooterGame.js';
import {
  BUCKET_WIDTH_PCT,
  RAIN_ROUND_DURATION_S,
  createInitialRainCatcherState,
  moveBucket,
  spawnRainDrop,
  stepRainState,
  type RainDropKind,
} from './rainCatcherLogic.js';

interface RainCatcherGameProps {
  onBackToWell: () => void;
  onFinishRound: (score: number) => Promise<MinigameRewardResult | null> | void;
  onStartNewRound?: () => Promise<boolean>;
  cooldownSeconds?: number;
  capReached?: boolean;
}

export function RainCatcherGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: RainCatcherGameProps) {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(createInitialRainCatcherState());
  const finishedRef = useRef(false);
  const spawnAccumRef = useRef(0);
  const dropSeqRef = useRef(0);
  const onFinishRef = useRef(onFinishRound);
  onFinishRef.current = onFinishRound;

  const [uiState, setUiState] = useState(stateRef.current);
  const [phase, setPhase] = useState<'playing' | 'ended'>('playing');
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [pending, setPending] = useState(false);

  const resetAndPlay = () => {
    stateRef.current = createInitialRainCatcherState();
    finishedRef.current = false;
    spawnAccumRef.current = 0;
    dropSeqRef.current = 0;
    setUiState(stateRef.current);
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

      let st = stateRef.current;
      spawnAccumRef.current += dt;
      while (spawnAccumRef.current >= 0.42) {
        spawnAccumRef.current -= 0.42;
        dropSeqRef.current += 1;
        const seq = dropSeqRef.current;
        const kind: RainDropKind = seq % 7 === 0 ? 'golden' : seq % 5 === 0 ? 'mud' : 'blue';
        const xPct = 10 + ((seq * 29 + Math.floor(Math.random() * 19)) % 81);
        const speed = 52 + Math.min(28, st.elapsedSec * 2.5);
        st = spawnRainDrop(st, xPct, kind, speed);
      }

      const stepped = stepRainState(st, dt);
      stateRef.current = stepped.next;
      setUiState(stepped.next);

      if (stepped.next.elapsedSec >= RAIN_ROUND_DURATION_S && !finishedRef.current) {
        finishedRef.current = true;
        setPhase('ended');
        setPending(true);
        Promise.resolve(onFinishRef.current(stepped.next.score))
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'playing') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        stateRef.current = moveBucket(stateRef.current, stateRef.current.bucketXPct - 9);
        setUiState(stateRef.current);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        stateRef.current = moveBucket(stateRef.current, stateRef.current.bucketXPct + 9);
        setUiState(stateRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase]);

  const handlePointer = (clientX: number) => {
    if (phase !== 'playing' || !arenaRef.current) return;
    const rect = arenaRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    stateRef.current = moveBucket(stateRef.current, pct);
    setUiState(stateRef.current);
  };

  const timeLeft = Math.max(0, Math.ceil(RAIN_ROUND_DURATION_S - uiState.elapsedSec));

  return (
    <div data-testid="rain-catcher-game" className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2">
          <span className="pixel-font px-2 py-1 rounded bg-[#e0f2fe] border border-[#0284c7] text-[#075985]">
            ⏱ {timeLeft}s
          </span>
          <span className="pixel-font px-2 py-1 rounded bg-[#faebd0] border border-[#b57a42]">
            💧 Score: {uiState.score}
          </span>
          {uiState.combo >= 3 && (
            <span className="pixel-font px-2 py-1 rounded bg-[#fef08a] border border-[#ca8a04] text-[#854d0e]">
              🔥 {uiState.combo}×
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onBackToWell}
          className="zone-chip pixel-font px-2.5 py-1 font-bold"
        >
          ← Back
        </button>
      </div>

      <div
        ref={arenaRef}
        onPointerMove={(e) => handlePointer(e.clientX)}
        onPointerDown={(e) => handlePointer(e.clientX)}
        className="relative w-full h-[300px] sm:h-[340px] rounded-lg border-2 border-[#122d52] bg-gradient-to-b from-[#1e3a5f] via-[#2b588c] to-[#4e7a3f] overflow-hidden select-none touch-none cursor-ew-resize"
      >
        <div className="absolute top-2 left-2 text-[10.5px] text-[#dbeafe] bg-black/35 px-2 py-0.5 rounded">
          Drag or use ← / → • 💧 +1 • ✨ Golden +3 • 🟤 Mud -2
        </div>

        {uiState.drops.map((d) => (
          <div
            key={d.id}
            style={{ left: `${d.xPct}%`, top: `${d.yPct}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 text-xl pointer-events-none ${
              d.kind === 'golden' ? 'drop-shadow-[0_0_6px_#fde047]' : ''
            }`}
          >
            {d.kind === 'golden' ? '✨' : d.kind === 'mud' ? '🪨' : '💧'}
          </div>
        ))}

        {/* Rain Barrel Bucket */}
        <div
          style={{
            left: `${uiState.bucketXPct}%`,
            width: `${BUCKET_WIDTH_PCT}%`,
            bottom: '8%',
          }}
          className="absolute -translate-x-1/2 h-10 rounded-b-lg border-2 border-[#4a260f] bg-gradient-to-b from-[#a86430] to-[#7a451c] flex items-center justify-center shadow-lg pointer-events-none"
        >
          <div className="w-[82%] h-2.5 rounded bg-[#4fa8ff] border border-[#1c4b82]" />
        </div>

        {phase === 'ended' && (
          <div className="absolute inset-0 bg-black/65 flex items-center justify-center p-4">
            <div className="wood-panel p-4 max-w-[360px] w-full flex flex-col items-center text-center gap-2.5 text-[#3d210f]">
              <div className="pixel-font text-sm font-bold">⛈️ RAIN CATCH COMPLETE!</div>
              <div className="text-xs">
                Final Score: <strong>{uiState.score}</strong> ({uiState.caughtBlue} 💧,{' '}
                {uiState.caughtGolden} ✨)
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
