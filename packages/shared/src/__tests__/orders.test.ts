import { describe, expect, it } from 'vitest';
import {
  CROP_CONFIGS,
  MAX_GOLD_PER_WATER,
  ORDER_BOARD_MAX_SLOTS,
  ORDER_BOARD_MIN_SLOTS,
  calculateBoatContractRewards,
  calculateOrderRewards,
  getBoatCrateCount,
  getItemEmbeddedWater,
  getOrderBoardSlotCount,
  type CropId,
} from '../index.js';

describe('Order Board & Weekly Boat solvency math', () => {
  it('scales Order Board slot count between 6 and 9 and Boat crates between 3 and 5', () => {
    expect(getOrderBoardSlotCount(1)).toBe(ORDER_BOARD_MIN_SLOTS);
    expect(getOrderBoardSlotCount(3)).toBe(7);
    expect(getOrderBoardSlotCount(5)).toBe(8);
    expect(getOrderBoardSlotCount(7)).toBe(ORDER_BOARD_MAX_SLOTS);
    expect(getOrderBoardSlotCount(10)).toBe(ORDER_BOARD_MAX_SLOTS);

    expect(getBoatCrateCount(1)).toBe(3);
    expect(getBoatCrateCount(3)).toBe(4);
    expect(getBoatCrateCount(6)).toBe(5);
  });

  it('pays 0 Harvest Gold on standard orders and caps Premium HG strictly below MAX_GOLD_PER_WATER', () => {
    const cropIds = Object.keys(CROP_CONFIGS) as CropId[];
    for (const cropId of cropIds) {
      const std = calculateOrderRewards([{ itemKey: `crop:${cropId}`, requiredQty: 4 }], false);
      expect(std.rewardGold).toBe(0);
      expect(std.rewardBucks).toBeGreaterThan(0);
      expect(std.rewardXp).toBeGreaterThan(0);

      const prem = calculateOrderRewards([{ itemKey: `crop:${cropId}`, requiredQty: 4 }], true);
      expect(prem.embeddedWater).toBeGreaterThan(0);
      expect(prem.rewardGold).toBeGreaterThan(0);
      expect(prem.rewardGold / prem.embeddedWater).toBeLessThanOrEqual(MAX_GOLD_PER_WATER);
    }
  });

  it('keeps wood at 0 embedded water and 0 HG contribution', () => {
    expect(getItemEmbeddedWater('wood')).toBe(0);
    const woodOnly = calculateOrderRewards([{ itemKey: 'wood', requiredQty: 10 }], true);
    expect(woodOnly.embeddedWater).toBe(0);
    expect(woodOnly.rewardGold).toBe(0);

    const boat = calculateBoatContractRewards([
      { itemKey: 'crop:wheat', requiredQty: 10 },
      { itemKey: 'crop:tomato', requiredQty: 8 },
      { itemKey: 'wood', requiredQty: 15 },
    ]);
    expect(boat.embeddedWater).toBeGreaterThan(0);
    expect(boat.completionBonusGold / boat.embeddedWater).toBeLessThanOrEqual(MAX_GOLD_PER_WATER);
    expect(boat.crateRewards).toHaveLength(3);
  });
});
