import { CROP_CONFIGS } from './economy.js';
import type { CropId } from './types.js';

export type ItemCategory =
  | 'crop'
  | 'seed'
  | 'feed'
  | 'animal_product'
  | 'crafted'
  | 'material';

export interface ItemDef {
  key: string;
  name: string;
  emoji: string;
  category: ItemCategory;
  unlockLevel: number;
  shedSlotsPerUnit: number;
  sellBucksPerUnit: number;
  sellGoldPerUnit: number;
  sellable: boolean;
}

const CROP_EMOJIS: Record<CropId, string> = {
  wheat: '🌾',
  potato: '🥔',
  tomato: '🍅',
  carrot: '🥕',
  strawberry: '🍓',
  corn: '🌽',
  pumpkin: '🎃',
  sugarcane: '🎋',
  golden_berry: '✨',
  cotton: '☁️',
  sunflower: '🌻',
};

const cropEntries: Record<string, ItemDef> = {};
const seedEntries: Record<string, ItemDef> = {};

for (const crop of Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>) {
  cropEntries[`crop:${crop.id}`] = {
    key: `crop:${crop.id}`,
    name: crop.name,
    emoji: CROP_EMOJIS[crop.id],
    category: 'crop',
    unlockLevel: crop.unlockLevel,
    shedSlotsPerUnit: crop.shedSlotsPerUnit,
    sellBucksPerUnit: crop.sellBucksPerUnit,
    sellGoldPerUnit: crop.sellGoldPerUnit,
    sellable: true,
  };
  seedEntries[`seed:${crop.id}`] = {
    key: `seed:${crop.id}`,
    name: `${crop.name} Seeds`,
    emoji: CROP_EMOJIS[crop.id],
    category: 'seed',
    unlockLevel: crop.unlockLevel,
    shedSlotsPerUnit: 0,
    sellBucksPerUnit: 0,
    sellGoldPerUnit: 0,
    sellable: false,
  };
}

export const ITEM_DEFS: Record<string, ItemDef> = {
  ...cropEntries,
  ...seedEntries,

  // Feed Mill items (Lv 3+)
  'feed:chicken_feed': {
    key: 'feed:chicken_feed',
    name: 'Chicken Feed',
    emoji: '🥣',
    category: 'feed',
    unlockLevel: 3,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 10,
    sellGoldPerUnit: 0.45,
    sellable: true,
  },
  'feed:pig_mash': {
    key: 'feed:pig_mash',
    name: 'Pig Mash',
    emoji: '🪣',
    category: 'feed',
    unlockLevel: 5,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 24,
    sellGoldPerUnit: 0.9,
    sellable: true,
  },
  'feed:sheep_feed': {
    key: 'feed:sheep_feed',
    name: 'Sheep Feed',
    emoji: '🌿',
    category: 'feed',
    unlockLevel: 7,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 28,
    sellGoldPerUnit: 0.9,
    sellable: true,
  },
  'feed:cow_fodder': {
    key: 'feed:cow_fodder',
    name: 'Cow Fodder',
    emoji: '🌾',
    category: 'feed',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 42,
    sellGoldPerUnit: 1.5,
    sellable: true,
  },
  'feed:recovery_tonic': {
    key: 'feed:recovery_tonic',
    name: 'Recovery Tonic',
    emoji: '🧪',
    category: 'feed',
    unlockLevel: 3,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 22,
    sellGoldPerUnit: 1.4,
    sellable: true,
  },

  // Animal Products
  'animal:egg': {
    key: 'animal:egg',
    name: 'Farm Egg',
    emoji: '🥚',
    category: 'animal_product',
    unlockLevel: 3,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 14,
    sellGoldPerUnit: 0.35,
    sellable: true,
  },
  'animal:truffle': {
    key: 'animal:truffle',
    name: 'Forest Truffle',
    emoji: '🍄',
    category: 'animal_product',
    unlockLevel: 5,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 26,
    sellGoldPerUnit: 0.58,
    sellable: true,
  },
  'animal:wool': {
    key: 'animal:wool',
    name: 'Cozy Wool',
    emoji: '🧶',
    category: 'animal_product',
    unlockLevel: 7,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 38,
    sellGoldPerUnit: 0.72,
    sellable: true,
  },
  'animal:milk': {
    key: 'animal:milk',
    name: 'Fresh Milk',
    emoji: '🥛',
    category: 'animal_product',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 55,
    sellGoldPerUnit: 0.95,
    sellable: true,
  },

  // Raw Quarry / Sawmill Materials (0 embedded water -> 0 Harvest Gold)
  'mat:stone': {
    key: 'mat:stone',
    name: 'Quarry Stone',
    emoji: '🪨',
    category: 'material',
    unlockLevel: 2,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 4,
    sellGoldPerUnit: 0,
    sellable: true,
  },
  'mat:plank': {
    key: 'mat:plank',
    name: 'Oak Plank',
    emoji: '🪵',
    category: 'material',
    unlockLevel: 2,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 6,
    sellGoldPerUnit: 0,
    sellable: true,
  },
  'mat:iron_ore': {
    key: 'mat:iron_ore',
    name: 'Iron Ore',
    emoji: '⛓️',
    category: 'material',
    unlockLevel: 4,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 10,
    sellGoldPerUnit: 0,
    sellable: true,
  },
  'mat:gold_ore': {
    key: 'mat:gold_ore',
    name: 'Gold Vein Ore',
    emoji: '🪨',
    category: 'material',
    unlockLevel: 7,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 18,
    sellGoldPerUnit: 0,
    sellable: true,
  },

  // Bakery (Lv 4+)
  'crafted:bread': {
    key: 'crafted:bread',
    name: 'Country Bread',
    emoji: '🍞',
    category: 'crafted',
    unlockLevel: 4,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 22,
    sellGoldPerUnit: 1.2,
    sellable: true,
  },
  'crafted:potato_roll': {
    key: 'crafted:potato_roll',
    name: 'Potato Roll',
    emoji: '🥐',
    category: 'crafted',
    unlockLevel: 4,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 38,
    sellGoldPerUnit: 2.1,
    sellable: true,
  },
  'crafted:tomato_pie': {
    key: 'crafted:tomato_pie',
    name: 'Tomato Tart',
    emoji: '🥧',
    category: 'crafted',
    unlockLevel: 5,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 64,
    sellGoldPerUnit: 3.4,
    sellable: true,
  },
  'crafted:carrot_cake': {
    key: 'crafted:carrot_cake',
    name: 'Carrot Cake',
    emoji: '🍰',
    category: 'crafted',
    unlockLevel: 6,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 72,
    sellGoldPerUnit: 3.3,
    sellable: true,
  },

  // Preserves Kitchen (Lv 6+)
  'crafted:tomato_jam': {
    key: 'crafted:tomato_jam',
    name: 'Tomato Chutney',
    emoji: '🥫',
    category: 'crafted',
    unlockLevel: 6,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 62,
    sellGoldPerUnit: 3.4,
    sellable: true,
  },
  'crafted:carrot_soup': {
    key: 'crafted:carrot_soup',
    name: 'Roasted Carrot Soup',
    emoji: '🍲',
    category: 'crafted',
    unlockLevel: 6,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 74,
    sellGoldPerUnit: 3.8,
    sellable: true,
  },
  'crafted:pumpkin_preserves': {
    key: 'crafted:pumpkin_preserves',
    name: 'Spiced Pumpkin Jar',
    emoji: '🍯',
    category: 'crafted',
    unlockLevel: 7,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 175,
    sellGoldPerUnit: 6.8,
    sellable: true,
  },
  'crafted:berry_elixir': {
    key: 'crafted:berry_elixir',
    name: 'Golden Berry Elixir',
    emoji: '🍾',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 310,
    sellGoldPerUnit: 10.5,
    sellable: true,
  },

  // Loom (Lv 8+)
  'crafted:wool_yarn': {
    key: 'crafted:wool_yarn',
    name: 'Spun Yarn',
    emoji: '🧵',
    category: 'crafted',
    unlockLevel: 8,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 92,
    sellGoldPerUnit: 1.5,
    sellable: true,
  },
  'crafted:cozy_scarf': {
    key: 'crafted:cozy_scarf',
    name: 'Cozy Scarf',
    emoji: '🧣',
    category: 'crafted',
    unlockLevel: 8,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 205,
    sellGoldPerUnit: 3.0,
    sellable: true,
  },
  'crafted:farm_blanket': {
    key: 'crafted:farm_blanket',
    name: 'Homestead Quilt',
    emoji: '🛏️',
    category: 'crafted',
    unlockLevel: 9,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 250,
    sellGoldPerUnit: 3.6,
    sellable: true,
  },
  'crafted:royal_tapestry': {
    key: 'crafted:royal_tapestry',
    name: 'Golden Tapestry',
    emoji: '🎏',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 380,
    sellGoldPerUnit: 8.0,
    sellable: true,
  },

  // West Orchard Perennial Fruits (Lv 6+)
  'fruit:apple': {
    key: 'fruit:apple',
    name: 'Crisp Apple',
    emoji: '🍎',
    category: 'crop',
    unlockLevel: 6,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 24,
    sellGoldPerUnit: 1.05,
    sellable: true,
  },
  'fruit:cherry': {
    key: 'fruit:cherry',
    name: 'Sweet Cherry',
    emoji: '🍒',
    category: 'crop',
    unlockLevel: 9,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 36,
    sellGoldPerUnit: 1.45,
    sellable: true,
  },

  // Dairy (Lv 10)
  'crafted:butter': {
    key: 'crafted:butter',
    name: 'Churned Butter',
    emoji: '🧈',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 130,
    sellGoldPerUnit: 2.0,
    sellable: true,
  },
  'crafted:cream_cheese': {
    key: 'crafted:cream_cheese',
    name: 'Herb Cheese',
    emoji: '🧀',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 170,
    sellGoldPerUnit: 3.2,
    sellable: true,
  },
  'crafted:golden_yogurt': {
    key: 'crafted:golden_yogurt',
    name: 'Berry Yogurt',
    emoji: '🍦',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 290,
    sellGoldPerUnit: 5.5,
    sellable: true,
  },
  'crafted:artisan_wheel': {
    key: 'crafted:artisan_wheel',
    name: 'Artisan Cheese Wheel',
    emoji: '🛞',
    category: 'crafted',
    unlockLevel: 10,
    shedSlotsPerUnit: 1,
    sellBucksPerUnit: 340,
    sellGoldPerUnit: 5.2,
    sellable: true,
  },
};

export function getItemDef(itemKey: string): ItemDef | undefined {
  return ITEM_DEFS[itemKey];
}

/**
 * Calculates total Shed storage slots consumed by all non-seed inventory items
 * (crops, animal products, feeds, crafted goods, and quarry/sawmill materials).
 * Woodpile lumber (`profiles.wood`) and `seed:*` items consume 0 Shed slots.
 */
export function calculateShedUsed(_wood: number, inventory: Record<string, number>): number {
  let used = 0;
  for (const [key, qty] of Object.entries(inventory)) {
    if (qty <= 0 || key.startsWith('seed:')) continue;
    const def = ITEM_DEFS[key];
    if (def) {
      used += qty * def.shedSlotsPerUnit;
    } else if (key.startsWith('crop:')) {
      const cropId = key.slice(5) as CropId;
      const cfg = CROP_CONFIGS[cropId];
      used += qty * (cfg ? cfg.shedSlotsPerUnit : 1);
    } else {
      used += qty;
    }
  }
  return used;
}
