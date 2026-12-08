export type ToastActionKind =
  | 'openWell'
  | 'openMarket'
  | 'openShed'
  | 'openBuild'
  | 'openWoodpile';

export interface FriendlyError {
  message: string;
  action?: {
    label: string;
    kind: ToastActionKind;
  };
}

/**
 * Maps server domain error codes into player-friendly messages with one-click recovery CTAs.
 */
export function formatDomainError(
  code: string | undefined,
  fallbackMessage: string,
): FriendlyError {
  switch (code) {
    case 'INSUFFICIENT_WATER':
      return {
        message: 'Not enough water! Play a Well mini-game to refill.',
        action: { label: 'Get Water', kind: 'openWell' },
      };
    case 'SHED_FULL':
      return {
        message: 'Your Shed is full! Sell crops or upgrade storage.',
        action: { label: 'Open Shed', kind: 'openShed' },
      };
    case 'INSUFFICIENT_BUCKS':
      return {
        message: 'Not enough Farm Bucks! Sell crops at the Market.',
        action: { label: 'Sell Crops', kind: 'openMarket' },
      };
    case 'NO_SEEDS':
    case 'INSUFFICIENT_SEEDS':
      return {
        message: 'Out of those seeds! Pick up more at the Seed Shop.',
        action: { label: 'Buy Seeds', kind: 'openBuild' },
      };
    case 'INSUFFICIENT_WOOD':
      return {
        message: 'Need more wood! Chop pine trees in the forest.',
        action: { label: 'Woodpile', kind: 'openWoodpile' },
      };
    case 'WOODPILE_FULL':
      return {
        message: 'Woodpile is full! Spend wood on Shed upgrades or Barn repair.',
        action: { label: 'Open Shed', kind: 'openShed' },
      };
    case 'LEVEL_TOO_LOW':
    case 'LEVEL_LOCKED':
      return {
        message: fallbackMessage || 'Level up by harvesting crops and orders to unlock this!',
      };
    case 'MINIGAME_COOLDOWN_ACTIVE':
      return {
        message: fallbackMessage || 'Well pump cooling down — tend your plots or wait a moment.',
      };
    case 'MINIGAME_DAILY_CAP_REACHED':
      return {
        message: 'Daily mini-game limit reached (15/15). Resets at UTC midnight!',
      };
    case 'RAIN_BARREL_NOT_READY':
      return {
        message: 'Rain Barrel needs at least 0.50 W before collecting!',
      };
    case 'RAIN_BARREL_MAX_TIER':
      return {
        message: 'Rain Barrel is already upgraded to max tier!',
      };
    case 'QUEST_PREREQUISITE_NOT_MET':
      return {
        message: 'Claim the previous tutorial step before this one!',
      };
    case 'QUEST_ALREADY_CLAIMED':
    case 'STREAK_ALREADY_CLAIMED':
      return {
        message: 'Already claimed! Check back later for new rewards.',
      };
    default:
      return {
        message: fallbackMessage || 'Action could not be completed.',
      };
  }
}
