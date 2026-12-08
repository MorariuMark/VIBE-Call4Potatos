import type { QuestFocusTarget, QuestProgressSnapshot, QuestStateSnapshot } from '@valleyyield/shared';
import { useState } from 'react';

interface QuestHudTrackerProps {
  quests: QuestStateSnapshot;
  busy: boolean;
  onFocusTarget: (target: QuestFocusTarget) => void;
  onClaimQuest: (quest: QuestProgressSnapshot) => void;
  onOpenHub: () => void;
}

export function QuestHudTracker({
  quests,
  busy,
  onFocusTarget,
  onClaimQuest,
  onOpenHub,
}: QuestHudTrackerProps) {
  const [collapsed, setCollapsed] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 768 : true),
  );

  const activeTutorial = !quests.tutorialSkipped
    ? quests.tutorial.find((q) => !q.claimed)
    : undefined;
  const activeDaily = quests.daily.filter((q) => !q.claimed);
  const pinned: QuestProgressSnapshot[] = [
    ...(activeTutorial ? [activeTutorial] : []),
    ...activeDaily,
  ].slice(0, 3);

  const claimableCount =
    (activeTutorial?.completed ? 1 : 0) +
    quests.daily.filter((q) => q.completed && !q.claimed).length +
    quests.achievements.filter((q) => q.completed && !q.claimed).length +
    (quests.dailyStreak.canClaimToday ? 1 : 0);

  return (
    <div
      data-testid="quest-hud-tracker"
      className="pointer-events-auto absolute top-[72px] left-2.5 sm:top-auto sm:left-auto sm:bottom-3 sm:right-3 z-20 flex flex-col items-start sm:items-end gap-1"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="quest-tracker-toggle"
          onClick={() => setCollapsed((c) => !c)}
          className="wood-panel px-2.5 py-1 pixel-font text-[9.5px] font-bold text-[#3d210f] flex items-center gap-1.5 cursor-pointer hover:brightness-105 shadow"
        >
          <span>📜 Quests</span>
          {claimableCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#2f7d22] text-[#f4ffe8] text-[8.5px]">
              {claimableCount}
            </span>
          )}
          <span className="text-[8px]">{collapsed ? '▾' : '▴'}</span>
        </button>
      </div>

      {!collapsed && (
        <div className="wood-panel w-[240px] sm:w-[264px] p-2 flex flex-col gap-1.5 shadow-xl">
          {pinned.length === 0 ? (
            <div className="wood-inner p-2 text-[11px] text-[#4a2610] text-center">
              All daily quests complete!
            </div>
          ) : (
            pinned.map((q) => (
              <div
                key={`${q.questId}-${q.periodKey}`}
                className="wood-inner px-2 py-1.5 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => onFocusTarget(q.focusTarget)}
                  className="flex-1 min-w-0 text-left cursor-pointer hover:opacity-85"
                >
                  <div className="pixel-font text-[9px] font-bold text-[#3d210f] truncate">
                    {q.category === 'tutorial' ? `⭐ ${q.title}` : `☀ ${q.title}`}
                  </div>
                  <div className="text-[10px] text-[#6b3a1b]">
                    {q.progress}/{q.targetCount} • +{q.reward.bucks} B
                    {q.reward.xp > 0 ? `, +${q.reward.xp} XP` : ''}
                  </div>
                </button>
                {q.completed ? (
                  <button
                    type="button"
                    data-testid={`quest-claim-${q.questId}`}
                    disabled={busy}
                    onClick={() => onClaimQuest(q)}
                    className="pixel-font px-2 py-1 rounded border border-[#1c4f13] bg-[#2f7d22] text-[#f4ffe8] text-[9px] font-bold cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    Claim
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onFocusTarget(q.focusTarget)}
                    className="zone-chip pixel-font px-1.5 py-0.5 text-[8.5px] shrink-0"
                  >
                    Go
                  </button>
                )}
              </div>
            ))
          )}
          <button
            type="button"
            onClick={onOpenHub}
            className="zone-chip pixel-font w-full py-1 text-[9px] font-bold text-center"
          >
            🏠 Open Daily Streak &amp; Almanac
          </button>
        </div>
      )}
    </div>
  );
}
