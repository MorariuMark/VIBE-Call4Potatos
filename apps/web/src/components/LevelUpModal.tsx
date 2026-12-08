import { LEVEL_UNLOCKS, type LevelUnlockCategory } from '@valleyyield/shared';

interface LevelUpModalProps {
  level: number;
  onClose: () => void;
}

const CATEGORY_BADGE: Record<LevelUnlockCategory, { label: string; cls: string }> = {
  crop: { label: 'CROP', cls: 'bg-[#2f7d22] text-[#f2ffe8]' },
  building: { label: 'BUILDING', cls: 'bg-[#8c5218] text-[#fff2d6]' },
  zone: { label: 'ZONE', cls: 'bg-[#1d648c] text-[#e8f8ff]' },
  feature: { label: 'FEATURE', cls: 'bg-[#6b2d8c] text-[#faeaff]' },
};

export function LevelUpModal({ level, onClose }: LevelUpModalProps) {
  const unlocks = LEVEL_UNLOCKS[level] ?? [
    { icon: '⭐', label: 'New valley milestones & stronger farm rewards', category: 'feature' as const },
  ];

  return (
    <div
      data-testid="level-up-modal"
      className="pointer-events-auto absolute inset-0 z-50 bg-black/55 flex items-center justify-center p-3"
    >
      <div className="wood-panel w-full max-w-[400px] flex flex-col p-4 gap-3 text-[#3d210f] border-2 border-[#ffd447] shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="pixel-font text-sm sm:text-base font-bold text-[#73420a]">
            🎉 LEVEL UP! LV {level}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close level up"
            className="zone-chip pixel-font px-2 py-0.5 text-[10px] font-bold"
          >
            ✕
          </button>
        </div>

        <div className="wood-inner p-2.5 flex flex-col gap-2">
          <div className="pixel-font text-[10px] font-bold text-[#593310]">
            NEWLY UNLOCKED AT LEVEL {level}
          </div>
          <div className="flex flex-col gap-1.5">
            {unlocks.map((item) => {
              const badge = CATEGORY_BADGE[item.category];
              return (
                <div
                  key={`${item.category}-${item.label}`}
                  className="flex items-center gap-2 rounded border border-[#c99b66] bg-[#fff4da] px-2.5 py-1.5"
                >
                  <span className="text-base leading-none">{item.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-[#3d210f] leading-tight">
                      {item.label}
                    </div>
                  </div>
                  <span className={`pixel-font text-[8px] font-bold px-1.5 py-0.5 rounded ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          data-testid="level-up-close-btn"
          onClick={onClose}
          className="pixel-font w-full rounded border-2 border-[#1c4f13] bg-[#2f7d22] hover:bg-[#379428] py-2 text-xs font-bold text-[#f4ffe8] shadow cursor-pointer active:scale-[0.99] transition-transform"
        >
          🌱 Keep Farming!
        </button>
      </div>
    </div>
  );
}
