export function DesktopTopAdSlot() {
  return (
    <div
      data-testid="ad-desktop-top"
      className="hidden lg:flex shrink-0 justify-center pt-4 px-5"
    >
      <div className="w-[728px] h-[90px] rounded-lg border border-[#3a2c22] bg-[#1b1614] flex flex-col items-center justify-center text-[#8f7962]">
        <span className="pixel-font text-[10px] tracking-wider">
          GPT AD LEADERBOARD PLACEHOLDER (728×90)
        </span>
        <span className="text-[11px] text-[#6e5d4c]">
          Non-intrusive desktop slot • ≥20px canvas margin
        </span>
      </div>
    </div>
  );
}

export function DesktopSidebarAdSlot() {
  return (
    <aside
      data-testid="ad-desktop-sidebar"
      className="hidden lg:flex shrink-0 w-[300px] items-center justify-center rounded-xl border border-[#3a2c22] bg-[#1b1614] p-3"
    >
      <div className="w-full h-[600px] max-h-full rounded-lg border border-dashed border-[#4d3b2d] flex flex-col items-center justify-center text-center px-4 text-[#8f7962] gap-2">
        <span className="pixel-font text-[10px]">
          SIDEBAR AD SLOT (300×600)
        </span>
        <span className="text-[11px] text-[#6e5d4c]">
          Separated ≥20px from game canvas • Reserved for GPT-compliant partners
        </span>
      </div>
    </aside>
  );
}

export function MobileBottomAdSlot() {
  return (
    <footer
      data-testid="ad-mobile-bottom"
      className="flex lg:hidden shrink-0 h-[58px] items-center justify-center bg-[#141110] border-t border-[#3a2c22] px-2"
    >
      <div className="w-[320px] h-[50px] rounded border border-[#3a2c22] bg-[#1e1815] flex items-center justify-center text-[#8f7962]">
        <span className="pixel-font text-[9px]">MOBILE AD ANCHOR (320×50)</span>
      </div>
    </footer>
  );
}
