import { CROP_CONFIGS, type CropId, type HotbarToolId } from '@valleyyield/shared';

interface HotbarProps {
  activeTool: HotbarToolId;
  level: number;
  inventory: Record<string, number>;
  onSelectTool: (tool: HotbarToolId, label: string) => void;
  onOpenShed: () => void;
}

export function toolIdToCropId(tool: HotbarToolId): CropId | null {
  switch (tool) {
    case 'wheat_seeds':
      return 'wheat';
    case 'potato_seeds':
      return 'potato';
    case 'tomato_seeds':
      return 'tomato';
    case 'carrot_seeds':
      return 'carrot';
    case 'strawberry_seeds':
      return 'strawberry';
    case 'corn_seeds':
      return 'corn';
    case 'pumpkin_seeds':
      return 'pumpkin';
    case 'sugarcane_seeds':
      return 'sugarcane';
    case 'golden_berry_seeds':
      return 'golden_berry';
    case 'cotton_seeds':
      return 'cotton';
    case 'sunflower_seeds':
      return 'sunflower';
    default:
      return null;
  }
}

function SeedPixelIcon({ cropId }: { cropId: CropId }) {
  switch (cropId) {
    case 'wheat':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="9" width="2" height="5" fill="#c9932c" />
          <rect x="5" y="5" width="6" height="5" fill="#f5cc47" />
          <rect x="6" y="3" width="4" height="3" fill="#ffe67d" />
        </svg>
      );
    case 'potato':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="4" y="6" width="8" height="6" fill="#c98e46" />
          <rect x="5" y="7" width="4" height="3" fill="#e6b065" />
          <rect x="9" y="9" width="1" height="1" fill="#825320" />
        </svg>
      );
    case 'tomato':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="3" width="2" height="2" fill="#46ab27" />
          <rect x="4" y="5" width="8" height="7" fill="#e62b22" />
          <rect x="5" y="6" width="2" height="2" fill="#ff8f87" />
        </svg>
      );
    case 'carrot':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="3" fill="#49b528" />
          <rect x="5" y="5" width="6" height="4" fill="#f27918" />
          <rect x="6" y="9" width="4" height="4" fill="#d9600d" />
          <rect x="7" y="13" width="2" height="1" fill="#b34905" />
        </svg>
      );
    case 'corn':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="3" width="4" height="8" fill="#ffd633" />
          <rect x="4" y="8" width="2" height="5" fill="#52b830" />
          <rect x="10" y="8" width="2" height="5" fill="#52b830" />
          <rect x="6" y="11" width="4" height="3" fill="#3c9120" />
        </svg>
      );
    case 'pumpkin':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="3" width="2" height="2" fill="#4a8021" />
          <rect x="3" y="5" width="10" height="8" fill="#ff771a" />
          <rect x="6" y="5" width="4" height="8" fill="#ff9842" />
        </svg>
      );
    case 'golden_berry':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="3" width="4" height="2" fill="#5ec746" />
          <rect x="4" y="5" width="8" height="7" fill="#ffd93b" />
          <rect x="5" y="6" width="3" height="3" fill="#fff8b0" />
        </svg>
      );
    case 'strawberry':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="3" fill="#46b531" />
          <rect x="4" y="5" width="8" height="6" fill="#e62b4d" />
          <rect x="6" y="11" width="4" height="2" fill="#c71d3c" />
          <rect x="5" y="7" width="1" height="1" fill="#ffe680" />
          <rect x="9" y="8" width="1" height="1" fill="#ffe680" />
        </svg>
      );
    case 'sugarcane':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="6" y="2" width="4" height="12" fill="#7be055" />
          <rect x="5" y="6" width="6" height="1" fill="#49992b" />
          <rect x="5" y="10" width="6" height="1" fill="#49992b" />
        </svg>
      );
    case 'cotton':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="10" width="2" height="4" fill="#6b4423" />
          <rect x="4" y="5" width="8" height="6" fill="#f5f7fa" />
          <rect x="5" y="4" width="6" height="2" fill="#ffffff" />
        </svg>
      );
    case 'sunflower':
      return (
        <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="7" y="10" width="2" height="4" fill="#46ab27" />
          <rect x="4" y="3" width="8" height="8" fill="#ffd92b" />
          <rect x="6" y="5" width="4" height="4" fill="#6b3e1b" />
        </svg>
      );
  }
}

export function buildHotbarShortcutEntries(
  level: number,
  inventory: Record<string, number>,
): Array<{ id: HotbarToolId; label: string }> {
  const seedEntries = (Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>)
    .filter((crop) => level >= crop.unlockLevel || (inventory[`seed:${crop.id}`] ?? 0) > 0)
    .map((crop) => ({
      id: `${crop.id}_seeds` as HotbarToolId,
      label: `${crop.name} Seeds (x${inventory[`seed:${crop.id}`] ?? 0})`,
    }));

  return [
    { id: 'hoe', label: 'Copper Hoe (Smart Farm / Harvest)' },
    { id: 'watering_can', label: 'Watering Can' },
    { id: 'axe', label: 'Wood Axe (Chop Pine Trees)' },
    ...seedEntries,
    { id: 'shed_inspect', label: 'Shed & Storage' },
    { id: 'lantern', label: 'Inspect Plot (Open Modal)' },
  ];
}

export function Hotbar({ activeTool, level, inventory, onSelectTool, onOpenShed }: HotbarProps) {
  const seedSlots = (Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>)
    .filter((crop) => level >= crop.unlockLevel || (inventory[`seed:${crop.id}`] ?? 0) > 0)
    .map((crop) => {
      const count = inventory[`seed:${crop.id}`] ?? 0;
      return {
        id: `${crop.id}_seeds` as HotbarToolId,
        label: `${crop.name} Seeds (x${count})`,
        count,
        icon: <SeedPixelIcon cropId={crop.id} />,
      };
    });

  const slots: {
    id: HotbarToolId;
    label: string;
    count?: number;
    onClick?: () => void;
    icon: JSX.Element;
  }[] = [
    {
      id: 'hoe',
      label: 'Copper Hoe (Smart Farm / Harvest)',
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
    ...seedSlots,
    {
      id: 'shed_inspect',
      label: 'Shed & Storage',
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
      label: 'Inspect Plot (Open Modal)',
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
      className="pointer-events-auto absolute bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 wood-panel p-1 sm:p-1.5 flex items-center gap-1.5 max-w-[calc(100%-12px)] overflow-x-auto"
    >
      {slots.map((slot) => (
        <button
          key={slot.id}
          type="button"
          title={slot.label}
          aria-label={slot.label}
          aria-pressed={activeTool === slot.id}
          data-testid={`hotbar-${slot.id}`}
          onClick={() => {
            if (slot.onClick) {
              slot.onClick();
            } else {
              onSelectTool(slot.id, slot.label);
            }
          }}
          className={`hotbar-slot shrink-0 ${activeTool === slot.id ? 'active' : ''}`}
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
