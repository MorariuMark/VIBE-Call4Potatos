import { describe, expect, it } from 'vitest';
import {
  FARM_CARD_KINDS,
  MEMORY_CARD_COUNT,
  MEMORY_PAIR_COUNT,
  computeMatchPoints,
  createShuffledMemoryDeck,
} from '../farmMemoryLogic.js';

function createDeterministicRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

describe('farmMemoryLogic', () => {
  it('creates 12 cards with 2 of each farm illustration kind', () => {
    const deck = createShuffledMemoryDeck(createDeterministicRng(7));
    expect(deck).toHaveLength(MEMORY_CARD_COUNT);

    const counts = new Map<string, number>();
    for (const card of deck) {
      counts.set(card.kind, (counts.get(card.kind) ?? 0) + 1);
    }

    expect(counts.size).toBe(MEMORY_PAIR_COUNT);
    for (const kind of FARM_CARD_KINDS) {
      expect(counts.get(kind)).toBe(2);
    }
  });

  it('produces symmetric grid coordinates centered around the table origin', () => {
    const deck = createShuffledMemoryDeck(createDeterministicRng(99));
    const sumX = deck.reduce((acc, c) => acc + c.x, 0);
    const sumZ = deck.reduce((acc, c) => acc + c.z, 0);
    expect(Math.abs(sumX)).toBeLessThan(1e-6);
    expect(Math.abs(sumZ)).toBeLessThan(1e-6);
  });

  it('awards streak points and full-clear time bonus deterministically', () => {
    expect(computeMatchPoints(1, false, 30)).toEqual({
      pairPoints: 2,
      clearBonus: 0,
      totalAwarded: 2,
    });
    expect(computeMatchPoints(2, false, 20)).toEqual({
      pairPoints: 3,
      clearBonus: 0,
      totalAwarded: 3,
    });
    expect(computeMatchPoints(5, true, 25)).toEqual({
      pairPoints: 4,
      clearBonus: 5,
      totalAwarded: 9,
    });
  });
});
