import type { QuestFocusTarget, QuestProgressSnapshot } from '@valleyyield/shared';

interface TutorialOverlayProps {
  tutorial: QuestProgressSnapshot[];
  tutorialSkipped: boolean;
  busy: boolean;
  onFocusTarget: (target: QuestFocusTarget) => void;
  onClaimQuest: (quest: QuestProgressSnapshot) => void;
  onSkipTutorial: () => void;
}

export function TutorialOverlay({
  tutorial,
  tutorialSkipped,
  busy,
  onFocusTarget,
  onClaimQuest,
  onSkipTutorial,
}: TutorialOverlayProps) {
  if (tutorialSkipped) return null;

  const activeStep = tutorial.find((q) => !q.claimed);
  if (!activeStep) return null;

  const stepNum = activeStep.stepNumber ?? 1;
  const totalSteps = tutorial.length;
  const pct = Math.min(100, Math.round((activeStep.progress / Math.max(1, activeStep.targetCount)) * 100));

  return (
    <div
      data-testid="tutorial-banner"
      className="pointer-events-auto absolute bottom-[76px] sm:bottom-[86px] left-1/2 -translate-x-1/2 z-20 w-[calc(100%-20px)] max-w-[460px]"
    >
      <div className="wood-panel px-2.5 py-2 flex items-center gap-2.5 border-2 border-[#ffd447] shadow-xl">
        <div
          className="w-8 h-8 rounded-lg bg-[#fff2d1] border-2 border-[#8c5218] flex items-center justify-center text-base shrink-0"
          aria-hidden="true"
        >
          🧑‍🌾
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="pixel-font text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#8c5218] text-[#fff2d6]">
              STEP {stepNum}/{totalSteps}
            </span>
            <span className="pixel-font text-[10px] sm:text-[11px] font-bold text-[#3d210f] truncate">
              {activeStep.title}
            </span>
          </div>
          <div className="text-[11px] text-[#4a2610] leading-snug mt-0.5 truncate">
            {activeStep.completed ? activeStep.hint : activeStep.description}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-[#d8b888] overflow-hidden">
              <div
                className="h-full bg-[#2f7d22] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="pixel-font text-[8.5px] font-bold text-[#593310]">
              {activeStep.progress}/{activeStep.targetCount}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1 shrink-0">
          {activeStep.completed ? (
            <button
              type="button"
              data-testid="tutorial-claim-btn"
              disabled={busy}
              onClick={() => onClaimQuest(activeStep)}
              className="pixel-font px-2.5 py-1 rounded border-2 border-[#1c4f13] bg-[#2f7d22] hover:bg-[#379428] text-[9.5px] font-bold text-[#f4ffe8] shadow cursor-pointer disabled:opacity-50"
            >
              ✓ Claim +{activeStep.reward.bucks}B
            </button>
          ) : (
            <button
              type="button"
              data-testid="tutorial-go-btn"
              onClick={() => onFocusTarget(activeStep.focusTarget)}
              className="zone-chip active pixel-font px-2.5 py-1 text-[9.5px] font-bold"
            >
              👉 Go
            </button>
          )}
          <button
            type="button"
            data-testid="tutorial-skip-btn"
            disabled={busy}
            onClick={onSkipTutorial}
            className="pixel-font text-[8.5px] text-[#7a4b26] hover:text-[#3d210f] underline cursor-pointer text-right"
          >
            Skip Guide
          </button>
        </div>
      </div>
    </div>
  );
}
