import type { ProfileSnapshot, ProfileSummary } from '@valleyyield/shared';
import { useEffect, useState } from 'react';

interface TitleScreenModalProps {
  profile: ProfileSnapshot;
  profiles: ProfileSummary[];
  busy: boolean;
  onPlay: () => void;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (name: string) => void;
}

const LOADING_TIPS: readonly string[] = [
  'Tip: Rain Barrel collects passive free water every 10 minutes — free water grows crops cleanly while keeping Harvest Gold 100% ad-backed!',
  'Tip: Sell crops for Farm Bucks early to expand plots & Kitchens, then sell crafted goods with Backed Water for Harvest Gold.',
  'Tip: Chain 3 Truck Orders in a row to trigger the +25% Hot Streak reward multiplier!',
  'Tip: Place Decor from the Farm Shop to boost Farm Beauty up to +10% Harvest XP — and Scarecrows automatically repel Crow Raids.',
  'Tip: Watch a sponsored clip in the Well to trigger a 20× Rainstorm Boost (crop, craft & animal speed only)!',
  'Tip: Visit the Homestead Hub daily for your 7-Day Streak, Free Harvest Wheel spins, and Bucks-only Mystery Crates.',
  'Tip: Feed Mill & Repaired Barn unlock Cows, Sheep, Pigs & Chickens — keep Animals fed before their window expires so they never go Dormant.',
  'Tip: Bind a local email & scrypt password in the Valley Vault before redeeming Offerwall credits or requesting cashouts.',
];

export function TitleScreenModal({
  profile,
  profiles,
  busy,
  onPlay,
  onSwitchProfile,
  onCreateProfile,
}: TitleScreenModalProps) {
  const [tipIndex, setTipIndex] = useState(0);
  const [newName, setNewName] = useState('');
  const [showHowTo, setShowHowTo] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % LOADING_TIPS.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      data-testid="title-screen-modal"
      role="dialog"
      aria-modal="true"
      aria-label="ValleyYield Main Menu"
      className="pointer-events-auto fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
    >
      <div className="wood-panel w-full max-w-[540px] max-h-[88vh] overflow-y-auto p-4 sm:p-5 flex flex-col gap-3 text-[#3d210f] shadow-2xl">
        <div className="bg-gradient-to-b from-[#3f7d3a] to-[#275524] border-2 border-[#183816] rounded-lg px-4 py-3 text-center text-[#fff8e6] shadow-inner">
          <div className="pixel-font text-base sm:text-lg font-bold tracking-wide drop-shadow">
            🌾 VALLEYYIELD
          </div>
          <div className="text-[11px] sm:text-xs text-[#dcfce7] mt-0.5">
            Cozy 3D Homestead • Craft, Trade &amp; Revenue-Backed Harvest Gold (v1.0)
          </div>
        </div>

        <div className="wood-inner p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="pixel-font text-[10px] font-bold text-[#6b3a1b]">ACTIVE FARM</div>
              <div className="text-xs font-bold text-[#3d210f]">
                🪧 {profile.cosmetics.farmSignText} — <b>{profile.name}</b> (Lv {profile.level})
              </div>
            </div>
            <button
              type="button"
              data-testid="title-play-btn"
              onClick={onPlay}
              className="pixel-font px-4 py-2 rounded text-xs font-bold bg-[#2a7b4f] hover:bg-[#359460] border-2 border-[#14472b] text-white shadow cursor-pointer min-h-[44px]"
            >
              ▶ Play Farm
            </button>
          </div>

          {profiles.length > 1 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 pt-2 border-t border-[#d8b482]">
              <label
                htmlFor="title-profile-select"
                className="pixel-font text-[9.5px] font-bold text-[#5d2f14] shrink-0"
              >
                Switch Profile:
              </label>
              <select
                id="title-profile-select"
                data-testid="title-profile-select"
                value={profile.id}
                disabled={busy}
                onChange={(e) => onSwitchProfile(e.target.value)}
                className="flex-1 bg-[#fffaf0] border border-[#b9834c] rounded px-2 py-1.5 text-xs font-semibold"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Lv {p.level} • {p.farmBucks} B)
                  </option>
                ))}
              </select>
            </div>
          )}

          <form
            className="flex flex-col sm:flex-row gap-1.5 pt-2 border-t border-[#d8b482]"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newName.trim();
              if (!clean) return;
              onCreateProfile(clean);
              setNewName('');
            }}
          >
            <input
              type="text"
              data-testid="title-new-profile-input"
              value={newName}
              maxLength={24}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New farm profile name..."
              className="flex-1 bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              data-testid="title-create-profile-btn"
              disabled={busy || newName.trim().length === 0}
              className="pixel-font px-3 py-1.5 rounded text-[10px] font-bold bg-[#d97706] hover:bg-[#b45309] border border-[#92400e] text-white disabled:opacity-45 shrink-0"
            >
              + New Farm
            </button>
          </form>
        </div>

        <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-2.5 flex items-start justify-between gap-2 text-[11px]">
          <span>
            <b className="pixel-font text-[9.5px] text-[#5d2f14]">💡 VALLEY TIP:</b>{' '}
            {LOADING_TIPS[tipIndex]}
          </span>
          <button
            type="button"
            onClick={() => setTipIndex((i) => (i + 1) % LOADING_TIPS.length)}
            aria-label="Next farming tip"
            className="zone-chip pixel-font px-2 py-0.5 text-[9px] shrink-0"
          >
            Next ↻
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="title-howto-toggle"
            aria-expanded={showHowTo}
            onClick={() => setShowHowTo((s) => !s)}
            className="zone-chip pixel-font py-1.5 px-3 text-[10px] font-bold self-start"
          >
            {showHowTo ? '▾ Hide How-to-Play Guide' : '▸ 📖 How to Play & Shortcut Keys'}
          </button>

          {showHowTo && (
            <div
              data-testid="title-howto-body"
              className="wood-inner p-2.5 text-[11px] flex flex-col gap-1.5 leading-relaxed"
            >
              <div>
                <b>1. Plant &amp; Harvest:</b> Select a seed slot (<code>1–9</code>) and tap plots to plant, water, and harvest crops.
              </div>
              <div>
                <b>2. Water Sources:</b> Collect free Rain Barrel water, earn Backed Water in the 6 Well mini-games, or bind an account in Vault for Offerwalls.
              </div>
              <div>
                <b>3. Craft &amp; Fulfill:</b> Repair the Broken Barn at Lv 3, build Crafting Stations &amp; Animal Pens, and clear Truck Orders &amp; Boat Crates.
              </div>
              <div>
                <b>4. Shortcuts:</b> <code>1–9</code> select hotbar tool/seed, <code>E</code> toggle Edit Mode, <code>Esc</code> close open panels.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
