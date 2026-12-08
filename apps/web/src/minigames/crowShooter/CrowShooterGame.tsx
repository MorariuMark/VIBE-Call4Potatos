import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CROW_COUNTDOWN_S,
  CROW_ROUND_DURATION_S,
  PUMPKIN_COUNT,
  RIFLE_MAX_AMMO,
  RIFLE_RELOAD_DURATION_S,
  createRifleState,
  startReload,
  tickRifle,
  tryFireRifle,
  type RifleState,
} from './crowShooterLogic.js';
import { CrowShooterScene, type CrowShooterPhase } from './CrowShooterScene.js';
import { CrowShooterSound } from './CrowShooterSound.js';
import { RifleHandsOverlay } from './RifleHandsOverlay.js';

export interface MinigameRewardResult {
  waterGained: number;
  bucksGained: number;
}

interface CrowShooterGameProps {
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
  isRescue: boolean;
}

const BEST_SCORE_KEY = 'valleyyield:crow_shooter_best';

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

export function CrowShooterGame({
  onBackToWell,
  onFinishRound,
  onStartNewRound,
  cooldownSeconds = 0,
  capReached = false,
}: CrowShooterGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CrowShooterScene | null>(null);
  const soundRef = useRef<CrowShooterSound | null>(null);

  const [phase, setPhase] = useState<CrowShooterPhase>('countdown');
  const [countdownDisplay, setCountdownDisplay] = useState<string>('3');
  const [timeLeftS, setTimeLeftS] = useState<number>(CROW_ROUND_DURATION_S);
  const [score, setScore] = useState<number>(0);
  const [rescuedCount, setRescuedCount] = useState<number>(0);
  const [pumpkinsLeft, setPumpkinsLeft] = useState<number>(PUMPKIN_COUNT);
  const [shotsFired, setShotsFired] = useState<number>(0);
  const [hitsCount, setHitsCount] = useState<number>(0);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());
  const [muted, setMuted] = useState<boolean>(false);

  const [rifle, setRifle] = useState<RifleState>(() => createRifleState());
  const [aimPct, setAimPct] = useState<{ x: number; y: number }>({ x: 50, y: 42 });
  const [recoil, setRecoil] = useState<number>(0);
  const [muzzleFlash, setMuzzleFlash] = useState<boolean>(false);
  const [hitMarker, setHitMarker] = useState<boolean>(false);
  const [stolenFlash, setStolenFlash] = useState<boolean>(false);
  const [animTimeS, setAnimTimeS] = useState<number>(0);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [reward, setReward] = useState<MinigameRewardResult | null>(null);
  const [rewardPending, setRewardPending] = useState<boolean>(false);

  const phaseRef = useRef<CrowShooterPhase>('countdown');
  const rifleRef = useRef<RifleState>(createRifleState());
  const scoreRef = useRef<number>(0);
  const recoilRef = useRef<number>(0);
  const roundSubmittedRef = useRef<boolean>(false);
  const popupIdRef = useRef<number>(1);
  const onFinishRoundRef = useRef(onFinishRound);
  onFinishRoundRef.current = onFinishRound;

  const pushPopup = useCallback((xPct: number, yPct: number, text: string, isRescue: boolean) => {
    const id = popupIdRef.current++;
    setPopups((prev) => [...prev.slice(-6), { id, xPct, yPct, text, isRescue }]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  }, []);

  // Mount Three.js 3D pumpkin field & audio synthesizer once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const sound = new CrowShooterSound();
    soundRef.current = sound;

    const crowScene = new CrowShooterScene(container, {
      onScoreChange: (nextScore, nextRescued) => {
        scoreRef.current = nextScore;
        setScore(nextScore);
        setRescuedCount(nextRescued);
      },
      onPumpkinsLeftChange: (left) => {
        setPumpkinsLeft(left);
      },
      onPumpkinStolen: () => {
        sound.playPumpkinStolen();
        setStolenFlash(true);
        window.setTimeout(() => setStolenFlash(false), 380);
      },
    });
    sceneRef.current = crowScene;

    return () => {
      crowScene.dispose();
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

  // Countdown + 18-second game loop
  const [roundNonce, setRoundNonce] = useState(0);

  useEffect(() => {
    phaseRef.current = 'countdown';
    setPhase('countdown');
    setCountdownDisplay('3');
    setTimeLeftS(CROW_ROUND_DURATION_S);
    roundSubmittedRef.current = false;
    setReward(null);
    setRewardPending(false);

    sceneRef.current?.setPhase('countdown');

    let countdownStep = CROW_COUNTDOWN_S;
    soundRef.current?.playCountdownBeep(false);

    const countdownInterval = window.setInterval(() => {
      countdownStep -= 1;
      if (countdownStep > 0) {
        setCountdownDisplay(String(countdownStep));
        soundRef.current?.playCountdownBeep(false);
      } else {
        window.clearInterval(countdownInterval);
        setCountdownDisplay('GO!');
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
    let roundRemaining = CROW_ROUND_DURATION_S;

    const frame = (nowMs: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      setAnimTimeS((t) => t + dt);

      if (recoilRef.current > 0) {
        recoilRef.current = Math.max(0, recoilRef.current - dt * 6.5);
        setRecoil(recoilRef.current);
      }

      if (phaseRef.current === 'playing') {
        // Rifle reload tick
        const rifleTick = tickRifle(rifleRef.current, dt);
        if (rifleTick.next !== rifleRef.current) {
          rifleRef.current = rifleTick.next;
          setRifle(rifleTick.next);
        }
        if (rifleTick.completed) {
          soundRef.current?.playReloadDone();
        }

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

  const triggerManualReload = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const res = startReload(rifleRef.current);
    if (res.started) {
      rifleRef.current = res.next;
      setRifle(res.next);
      soundRef.current?.playReloadStart();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        triggerManualReload();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerManualReload]);

  const updateAimFromClient = useCallback((clientX: number, clientY: number) => {
    const arena = arenaRef.current;
    if (!arena) return null;
    const rect = arena.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    setAimPct({ x: xPct, y: yPct });
    return {
      ndcX: (xPct / 100) * 2 - 1,
      ndcY: -((yPct / 100) * 2 - 1),
      xPct,
      yPct,
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      updateAimFromClient(e.clientX, e.clientY);
    },
    [updateAimFromClient],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const aim = updateAimFromClient(e.clientX, e.clientY);
      if (phaseRef.current !== 'playing' || !aim) return;

      const fireRes = tryFireRifle(rifleRef.current);
      if (!fireRes.fired) {
        soundRef.current?.playEmptyClick();
        return;
      }

      rifleRef.current = fireRes.next;
      setRifle(fireRes.next);
      setShotsFired((s) => s + 1);

      soundRef.current?.playShot();
      if (fireRes.autoReloadStarted) {
        window.setTimeout(() => {
          if (phaseRef.current === 'playing') {
            soundRef.current?.playReloadStart();
          }
        }, 140);
      }

      recoilRef.current = 1.0;
      setRecoil(1.0);
      setMuzzleFlash(true);
      window.setTimeout(() => setMuzzleFlash(false), 70);

      const hitRes = sceneRef.current?.shootAtNdc(aim.ndcX, aim.ndcY);
      if (hitRes?.hit) {
        setHitsCount((h) => h + 1);
        soundRef.current?.playCrowHit(hitRes.rescuedPumpkin);
        setHitMarker(true);
        window.setTimeout(() => setHitMarker(false), 140);

        pushPopup(
          hitRes.screenX ?? aim.xPct,
          hitRes.screenY ?? aim.yPct,
          hitRes.rescuedPumpkin ? '+1 SAVED!' : '+1',
          hitRes.rescuedPumpkin,
        );
      }
    },
    [pushPopup, updateAimFromClient],
  );

  const handlePlayAgain = useCallback(async () => {
    if (onStartNewRound) {
      const ok = await onStartNewRound();
      if (!ok) return;
    }
    const freshRifle = createRifleState();
    rifleRef.current = freshRifle;
    setRifle(freshRifle);
    scoreRef.current = 0;
    setScore(0);
    setRescuedCount(0);
    setPumpkinsLeft(PUMPKIN_COUNT);
    setShotsFired(0);
    setHitsCount(0);
    recoilRef.current = 0;
    setRecoil(0);
    setPopups([]);
    sceneRef.current?.reset();
    setRoundNonce((n) => n + 1);
  }, [onStartNewRound]);

  const aimNormX = (aimPct.x - 50) / 50;
  const aimNormY = (aimPct.y - 50) / 50;
  const reloadProgress = rifle.reloading
    ? Math.max(0, Math.min(1, 1 - rifle.reloadRemainingS / RIFLE_RELOAD_DURATION_S))
    : 0;
  const accuracy = shotsFired > 0 ? Math.round((hitsCount / shotsFired) * 100) : 0;

  return (
    <div
      data-testid="crow-shooter-game"
      className="flex flex-col gap-2 w-full select-none"
    >
      {/* Top Wooden FPS HUD Strip */}
      <div className="rounded-md bg-[#2a170b] border-2 border-[#6b3a1b] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[#fff3dc]">
        <div className="flex items-center gap-3">
          <div
            data-testid="crow-timer"
            className={`pixel-font text-xs sm:text-sm font-bold px-2 py-0.5 rounded border ${
              timeLeftS <= 4 && phase === 'playing'
                ? 'bg-[#8c1d18] border-[#ff8b80] text-[#ffe4e0] animate-pulse'
                : 'bg-[#193d6e] border-[#7dc7ff] text-[#dff4ff]'
            }`}
          >
            ⏱ {timeLeftS.toFixed(1)}s
          </div>
          <div data-testid="crow-score" className="pixel-font text-xs sm:text-sm font-bold text-[#ffd54f]">
            CROWS: {score}
          </div>
          <div className="pixel-font text-[11px] sm:text-xs font-bold text-[#ffa447]">
            🎃 {pumpkinsLeft}/{PUMPKIN_COUNT}
          </div>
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
            data-testid="crow-exit-btn"
            onClick={onBackToWell}
            className="zone-chip pixel-font px-2 py-1 font-bold"
          >
            ← Well
          </button>
        </div>
      </div>

      {/* Interactive 3D + 2.5D Sticker Arena */}
      <div
        ref={arenaRef}
        data-testid="crow-arena"
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        className={`relative w-full h-[54vh] min-h-[320px] max-h-[520px] rounded-lg overflow-hidden border-3 border-[#3d210f] bg-[#7ec8f5] shadow-inner touch-none ${
          phase === 'playing' ? 'cursor-none' : 'cursor-default'
        }`}
      >
        {/* Three.js 3D Canvas Mount */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Subtle red edge flash if a crow escapes with a pumpkin */}
        {stolenFlash && (
          <div className="pointer-events-none absolute inset-0 border-4 border-[#ff3b30] bg-[#ff3b30]/15 z-10" />
        )}

        {/* Floating Comic Hit Popups */}
        {popups.map((p) => (
          <div
            key={p.id}
            className={`pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 pixel-font font-bold drop-shadow-[0_2px_0_#121010] animate-bounce ${
              p.isRescue ? 'text-sm sm:text-base text-[#7dff7a]' : 'text-xs sm:text-sm text-[#ffe066]'
            }`}
            style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
          >
            {p.text}
          </div>
        ))}

        {/* 2.5D Animated Sticker Rifle + Shooter Hands */}
        <RifleHandsOverlay
          aimNormX={aimNormX}
          aimNormY={aimNormY}
          recoil={recoil}
          muzzleFlash={muzzleFlash}
          reloading={rifle.reloading}
          reloadProgress={reloadProgress}
          timeS={animTimeS}
        />

        {/* Custom Crisp Crosshair Overlay */}
        {phase === 'playing' && (
          <div
            className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${aimPct.x}%`, top: `${aimPct.y}%` }}
          >
            <svg width="52" height="52" viewBox="0 0 52 52">
              {rifle.reloading && (
                <circle
                  cx="26"
                  cy="26"
                  r="20"
                  fill="none"
                  stroke="#ffd54f"
                  strokeWidth="4"
                  strokeDasharray={125.6}
                  strokeDashoffset={125.6 * (1 - reloadProgress)}
                  transform="rotate(-90 26 26)"
                />
              )}
              <circle
                cx="26"
                cy="26"
                r="14"
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
              />
              <circle
                cx="26"
                cy="26"
                r="14"
                fill="none"
                stroke="#121010"
                strokeWidth="1.6"
              />
              <line x1="26" y1="4" x2="26" y2="14" stroke="#121010" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="26" y1="38" x2="26" y2="48" stroke="#121010" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="4" y1="26" x2="14" y2="26" stroke="#121010" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="38" y1="26" x2="48" y2="26" stroke="#121010" strokeWidth="3.2" strokeLinecap="round" />
              <circle cx="26" cy="26" r="2.4" fill="#ff3b30" stroke="#ffffff" strokeWidth="1" />

              {hitMarker && (
                <g stroke="#ff3b30" strokeWidth="3.2" strokeLinecap="round">
                  <line x1="15" y1="15" x2="21" y2="21" />
                  <line x1="37" y1="15" x2="31" y2="21" />
                  <line x1="15" y1="37" x2="21" y2="31" />
                  <line x1="37" y1="37" x2="31" y2="31" />
                </g>
              )}
            </svg>
          </div>
        )}

        {/* Bottom-Left 10-Bullet Magazine & Reload HUD */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 left-2.5 z-30 rounded-lg bg-[#211209]/90 border-2 border-[#a86c32] px-2.5 py-2 text-[#fff3dc] flex flex-col gap-1.5 shadow-lg"
        >
          <div className="flex items-center justify-between gap-3">
            <span data-testid="crow-ammo" className="pixel-font text-[10px] sm:text-xs font-bold text-[#ffd54f]">
              AMMO {rifle.ammo}/{RIFLE_MAX_AMMO}
            </span>
            <button
              type="button"
              data-testid="crow-reload-btn"
              onClick={triggerManualReload}
              disabled={rifle.reloading || rifle.ammo === RIFLE_MAX_AMMO || phase !== 'playing'}
              className="zone-chip active pixel-font px-1.5 py-0.5 text-[9px] font-bold disabled:opacity-50"
            >
              {rifle.reloading ? 'RELOADING...' : 'RELOAD [R]'}
            </button>
          </div>

          {/* 10 individual cartridges */}
          <div className="flex items-center gap-1">
            {Array.from({ length: RIFLE_MAX_AMMO }).map((_, idx) => {
              const filled = idx < rifle.ammo;
              return (
                <div
                  key={idx}
                  className={`w-2 h-5 rounded-t-full rounded-b-sm border border-[#121010] transition-all ${
                    filled
                      ? 'bg-gradient-to-b from-[#ffe47a] via-[#f5b427] to-[#b86d14]'
                      : 'bg-[#3b291c] opacity-40'
                  }`}
                />
              );
            })}
          </div>

          {rifle.reloading && (
            <div className="w-full h-1.5 rounded-full bg-[#3d210f] overflow-hidden">
              <div
                className="h-full bg-[#ffd54f] transition-all duration-75"
                style={{ width: `${Math.round(reloadProgress * 100)}%` }}
              />
            </div>
          )}
        </div>

        {/* 3-2-1 Countdown Overlay */}
        {phase === 'countdown' && (
          <div
            data-testid="crow-countdown-overlay"
            className="pointer-events-none absolute inset-0 z-30 bg-black/35 flex flex-col items-center justify-center gap-2 text-center p-4"
          >
            <div className="pixel-font text-5xl sm:text-6xl font-bold text-[#ffe066] drop-shadow-[0_4px_0_#3d210f] animate-bounce">
              {countdownDisplay}
            </div>
            <div className="rounded-md bg-[#2a170b]/90 border-2 border-[#e8be82] px-3 py-1.5 text-xs sm:text-sm text-[#fff6e3] font-semibold max-w-[360px]">
              Shoot crows before they steal your pumpkins! 10-round mag • Press <span className="text-[#ffd54f] font-bold">R</span> to reload
            </div>
          </div>
        )}

        {/* End-of-Round Scoreboard */}
        {phase === 'finished' && (
          <div
            data-testid="crow-scoreboard"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black/60 flex items-center justify-center p-3"
          >
            <div className="wood-panel w-full max-w-[360px] p-3.5 flex flex-col gap-2.5 text-[#3d210f] text-center">
              <div className="pixel-font text-sm sm:text-base font-bold text-[#2a170b]">
                🎃 TIME&apos;S UP! ROUND COMPLETE
              </div>

              <div className="wood-inner p-2.5 grid grid-cols-2 gap-2 text-left">
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">CROWS SHOT</div>
                  <div data-testid="crow-final-score" className="pixel-font text-lg font-bold text-[#3d210f]">
                    {score}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">PUMPKINS LEFT</div>
                  <div className="pixel-font text-lg font-bold text-[#d96214]">
                    {pumpkinsLeft}/{PUMPKIN_COUNT}
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">ACCURACY</div>
                  <div className="pixel-font text-sm font-bold text-[#3d210f]">
                    {accuracy}%
                  </div>
                </div>
                <div className="rounded bg-[#fff6e3] border border-[#c78936] p-2">
                  <div className="text-[10px] text-[#7d471d] font-semibold">RESCUES / BEST</div>
                  <div className="pixel-font text-sm font-bold text-[#2f7d22]">
                    {rescuedCount} / {bestScore}
                  </div>
                </div>
              </div>

              <div className="rounded-md bg-[#193d6e] border-2 border-[#7dc7ff] px-3 py-2 text-[#eef8ff]">
                {rewardPending ? (
                  <div className="pixel-font text-[11px]">Crediting Well Water...</div>
                ) : reward ? (
                  <div data-testid="crow-reward-banner" className="pixel-font text-xs font-bold">
                    +{reward.waterGained.toFixed(2)} W &amp; +{reward.bucksGained} B CREDITED!
                  </div>
                ) : (
                  <div className="pixel-font text-[11px]">Score recorded!</div>
                )}
              </div>

              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  type="button"
                  data-testid="crow-play-again-btn"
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
                  data-testid="crow-back-well-btn"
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
