export type FloatingRewardTone = 'crop' | 'bucks' | 'gold' | 'water' | 'wood' | 'xp' | 'golden';

export interface FloatingRewardItem {
  id: number;
  text: string;
  tone: FloatingRewardTone;
  xPct: number;
  yPct: number;
}

const TONE_CLASSES: Record<FloatingRewardTone, string> = {
  crop: 'bg-[#2a5c1d]/95 border-[#8fe35c] text-[#f4ffe8]',
  bucks: 'bg-[#1f4f16]/95 border-[#6ce04d] text-[#ebffe4]',
  gold: 'bg-[#5c3907]/95 border-[#ffd54f] text-[#fff6cc]',
  water: 'bg-[#143966]/95 border-[#7dc7ff] text-[#e8f6ff]',
  wood: 'bg-[#4f2b12]/95 border-[#d99b52] text-[#fff1db]',
  xp: 'bg-[#2b2a6e]/95 border-[#a8a4ff] text-[#eef0ff]',
  golden: 'bg-[#734205]/95 border-[#ffe45e] text-[#fff9d4] shadow-[0_0_16px_rgba(255,213,79,0.7)]',
};

interface FloatingRewardsLayerProps {
  items: FloatingRewardItem[];
}

export function FloatingRewardsLayer({ items }: FloatingRewardsLayerProps) {
  if (items.length === 0) return null;
  return (
    <div
      data-testid="floating-rewards-layer"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      {items.map((item) => (
        <div
          key={item.id}
          style={{ left: `${item.xPct}%`, top: `${item.yPct}%` }}
          className={`floating-reward-pill pixel-font absolute px-2.5 py-1 rounded-full border-2 text-[10px] sm:text-xs font-bold shadow-lg whitespace-nowrap ${TONE_CLASSES[item.tone]}`}
        >
          {item.text}
        </div>
      ))}
    </div>
  );
}
