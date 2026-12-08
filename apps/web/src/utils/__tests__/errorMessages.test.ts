import { describe, expect, it } from 'vitest';
import { formatDomainError } from '../errorMessages.js';

describe('formatDomainError (S1.7)', () => {
  it('maps resource & storage domain codes to friendly messages and one-click actions', () => {
    expect(formatDomainError('INSUFFICIENT_WATER', 'Need 1.0 Water')).toEqual({
      message: 'Not enough water! Play a Well mini-game to refill.',
      action: { label: 'Get Water', kind: 'openWell' },
    });

    expect(formatDomainError('SHED_FULL', 'Shed full')).toEqual({
      message: 'Your Shed is full! Sell crops or upgrade storage.',
      action: { label: 'Open Shed', kind: 'openShed' },
    });

    expect(formatDomainError('INSUFFICIENT_BUCKS', 'Need 50 B')).toEqual({
      message: 'Not enough Farm Bucks! Sell crops at the Market.',
      action: { label: 'Sell Crops', kind: 'openMarket' },
    });

    expect(formatDomainError('NO_SEEDS', 'No seeds')).toEqual({
      message: 'Out of those seeds! Pick up more at the Seed Shop.',
      action: { label: 'Buy Seeds', kind: 'openBuild' },
    });

    expect(formatDomainError('WOODPILE_FULL', 'Full')).toEqual({
      message: 'Woodpile is full! Spend wood on Shed upgrades or Barn repair.',
      action: { label: 'Open Shed', kind: 'openShed' },
    });
  });

  it('preserves fallback details for level locks, cooldowns, and unknown errors', () => {
    expect(formatDomainError('LEVEL_TOO_LOW', 'Requires Level 4')).toEqual({
      message: 'Requires Level 4',
    });
    expect(formatDomainError('MINIGAME_DAILY_CAP_REACHED', 'Cap hit')).toEqual({
      message: 'Daily mini-game limit reached (15/15). Resets at UTC midnight!',
    });
    expect(formatDomainError(undefined, 'Something unexpected happened')).toEqual({
      message: 'Something unexpected happened',
    });
  });
});
