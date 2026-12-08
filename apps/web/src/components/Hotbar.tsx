import type { HotbarToolId } from '@valleyyield/shared';

interface HotbarProps {
  activeTool: HotbarToolId;
  inventory: Record<string, number>;
  onSelectTool: (tool: HotbarToolId, label: string) => void;
  onOpenShed: () => void;
}

export function Hotbar({ activeTool, inventory, onSelectTool, onOpenShed }: HotbarProps) {
  const wheatSeeds = inventory['seed:wheat'] ?? 0;
  const potatoSeeds = inventory['seed:potato'] ?? 0;
  const tomatoSeeds = inventory['seed:tomato'] ?? 0;

  const slots: {
    id: HotbarToolId;
    label: string;
    count?: number;
    onClick?: () => void;
    icon: JSX.Element;
  }[] = [
    {
      id: 'hoe',
      label: 'Copper Hoe (Harvest / Compost)',
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="11" width="2" height="2" fill="#7a4520" />
          <rect x="5" y="9" width="2" height="2" fill="#9c5c2d" />
          <rect x="7" y="7" width="2" height="2" fill="#9c5c2d" />
          <rect x="9" y="5" width="2" height="2" fill="#7a4520" />
          <rect x="7" y="2" width="6" height="3" fill="#c7d1de" />
          <rect x="11" y="4" width="2" height="3" fill="#8b97a8" />
        </svg>
      ),
    },
    {
      id: 'watering_can',
      label: 'Watering Can',
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="5" y="6" width="7" height="6" fill="#6384b0" />
          <rect x="6" y="7" width="3" height="2" fill="#8eb4e3" />
          <rect x="3" y="7" width="2" height="2" fill="#4c698f" />
          <rect x="2" y="6" width="2" height="2" fill="#7da5d6" />
          <rect x="7" y="4" width="4" height="2" fill="#4c698f" />
        </svg>
      ),
    },
    {
      id: 'axe',
      label: 'Wood Axe (Chop Pine Trees)',
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="11" width="2" height="2" fill="#7a4520" />
          <rect x="5" y="9" width="2" height="2" fill="#9c5c2d" />
          <rect x="7" y="7" width="2" height="2" fill="#9c5c2d" />
          <rect x="8" y="3" width="4" height="5" fill="#bfc9d6" />
          <rect x="11" y="4" width="2" height="4" fill="#8b97a8" />
        </svg>
      ),
    },
    {
      id: 'wheat_seeds',
      label: `Wheat Seeds (x${wheatSeeds})`,
      count: wheatSeeds,
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="9" width="2" height="5" fill="#c9932c" />
          <rect x="5" y="5" width="6" height="5" fill="#f5cc47" />
          <rect x="6" y="3" width="4" height="3" fill="#ffe67d" />
        </svg>
      ),
    },
    {
      id: 'potato_seeds',
      label: `Potato Seeds (x${potatoSeeds})`,
      count: potatoSeeds,
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="4" y="6" width="8" height="6" fill="#c98e46" />
          <rect x="5" y="7" width="4" height="3" fill="#e6b065" />
          <rect x="9" y="9" width="1" height="1" fill="#825320" />
        </svg>
      ),
    },
    {
      id: 'tomato_seeds',
      label: `Tomato Seeds (x${tomatoSeeds})`,
      count: tomatoSeeds,
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="3" width="2" height="2" fill="#46ab27" />
          <rect x="4" y="5" width="8" height="7" fill="#e62b22" />
          <rect x="5" y="6" width="2" height="2" fill="#ff8f87" />
        </svg>
      ),
    },
    {
      id: 'shed_inspect',
      label: 'Shed & Market',
      onClick: onOpenShed,
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="5" width="10" height="8" fill="#a86430" />
          <rect x="3" y="7" width="10" height="2" fill="#593216" />
          <rect x="7" y="7" width="2" height="2" fill="#ffd54f" />
        </svg>
      ),
    },
    {
      id: 'lantern',
      label: 'Inspect Plot',
      icon: (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="3" width="4" height="2" fill="#3a404a" />
          <rect x="5" y="5" width="6" height="7" fill="#ffcf4d" />
          <rect x="6" y="6" width="4" height="4" fill="#fff6b3" />
          <rect x="5" y="12" width="6" height="2" fill="#3a404a" />
        </svg>
      ),
    },
  ];

  return (
    <div
      data-testid="hud-hotbar"
      className="pointer-events-auto absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 wood-panel p-1 sm:p-1.5 flex items-center gap-1 max-w-[calc(100%-16px)]"
    >
      {slots.map((slot) => (
        <button
          key={slot.id}
          type="button"
          title={slot.label}
          data-testid={`hotbar-${slot.id}`}
          onClick={() => {
            if (slot.onClick) {
              slot.onClick();
            } else {
              onSelectTool(slot.id, slot.label);
            }
          }}
          className={`hotbar-slot ${activeTool === slot.id ? 'active' : ''}`}
        >
          {slot.icon}
          {typeof slot.count === 'number' && (
            <span className="pixel-font absolute bottom-0.5 right-0.5 text-[8px] text-white drop-shadow-[0_1px_0_#2b1408]">
              {slot.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
