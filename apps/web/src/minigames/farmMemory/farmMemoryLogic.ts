export const MEMORY_ROUND_DURATION_S = 45;
export const MEMORY_COUNTDOWN_S = 3;
export const MEMORY_COLS = 4;
export const MEMORY_ROWS = 3;
export const MEMORY_CARD_COUNT = MEMORY_COLS * MEMORY_ROWS;
export const MEMORY_PAIR_COUNT = MEMORY_CARD_COUNT / 2;

export const FARM_CARD_KINDS = [
  'wheat',
  'barn',
  'tractor',
  'pumpkin',
  'cow',
  'chicken',
] as const;

export type FarmCardKind = (typeof FARM_CARD_KINDS)[number];

export interface MemoryCardSlot {
  id: number;
  kind: FarmCardKind;
  row: number;
  col: number;
  x: number;
  z: number;
}

export const FARM_CARD_LABELS: Record<FarmCardKind, string> = {
  wheat: 'Wheat',
  barn: 'Red Barn',
  tractor: 'Tractor',
  pumpkin: 'Pumpkin',
  cow: 'Dairy Cow',
  chicken: 'Hen',
};

/**
 * Generates a shuffled 4x3 deck of 12 farm memory cards (6 matching pairs)
 * positioned symmetrically on the 3D wooden barn table.
 */
export function createShuffledMemoryDeck(rng: () => number = Math.random): MemoryCardSlot[] {
  const kinds: FarmCardKind[] = [];
  for (const kind of FARM_CARD_KINDS) {
    kinds.push(kind, kind);
  }

  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = tmp;
  }

  const spacingX = 2.35;
  const spacingZ = 2.65;
  const offsetX = ((MEMORY_COLS - 1) * spacingX) / 2;
  const offsetZ = ((MEMORY_ROWS - 1) * spacingZ) / 2;

  const deck: MemoryCardSlot[] = [];
  let id = 0;
  for (let row = 0; row < MEMORY_ROWS; row++) {
    for (let col = 0; col < MEMORY_COLS; col++) {
      deck.push({
        id,
        kind: kinds[id],
        row,
        col,
        x: col * spacingX - offsetX,
        z: row * spacingZ - offsetZ,
      });
      id++;
    }
  }

  return deck;
}

/**
 * Computes points earned for a matched pair, plus an optional clear-time bonus
 * when all 6 pairs are matched before the timer expires.
 */
export function computeMatchPoints(
  streak: number,
  clearedAll: boolean,
  timeLeftS: number,
): { pairPoints: number; clearBonus: number; totalAwarded: number } {
  const safeStreak = Math.max(1, Math.floor(streak));
  const pairPoints = 2 + Math.min(2, safeStreak - 1);
  const clearBonus = clearedAll ? Math.max(0, Math.floor(timeLeftS / 5)) : 0;
  return {
    pairPoints,
    clearBonus,
    totalAwarded: pairPoints + clearBonus,
  };
}
