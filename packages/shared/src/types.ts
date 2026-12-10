import type { QuestStateSnapshot } from './quests.js';

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type ZoneId =
  | 'starter_yard'
  | 'south_meadow'
  | 'pasture_clearing'
  | 'west_orchard';

export type CameraPresetId =
  | 'overview'
  | 'homestead'
  | 'plots'
  | 'farmer'
  | 'barn'
  | 'forest'
  | 'windmill'
  | 'mine'
  | 'dock'
  | 'market'
  | 'orders';

export interface VisualFilterSettings {
  outlines: boolean;
  ps1Pixel: boolean;
  dof: boolean;
  bloom: boolean;
  shadows: boolean;
  hud: boolean;
}

export type HotbarToolId =
  | 'hoe'
  | 'watering_can'
  | 'axe'
  | 'wheat_seeds'
  | 'potato_seeds'
  | 'tomato_seeds'
  | 'carrot_seeds'
  | 'strawberry_seeds'
  | 'corn_seeds'
  | 'pumpkin_seeds'
  | 'sugarcane_seeds'
  | 'golden_berry_seeds'
  | 'cotton_seeds'
  | 'sunflower_seeds'
  | 'shed_inspect'
  | 'lantern';

export type PlotCropStage =
  | 'empty'
  | 'planted_dry'
  | 'planted_wet'
  | 'mature'
  | 'withered';

export type CropId =
  | 'wheat'
  | 'potato'
  | 'tomato'
  | 'carrot'
  | 'strawberry'
  | 'corn'
  | 'pumpkin'
  | 'sugarcane'
  | 'golden_berry'
  | 'cotton'
  | 'sunflower';

export type GridRotation = 0 | 90 | 180 | 270;

export type DecorKind =
  | 'decor_flower_bed'
  | 'decor_picket_fence'
  | 'decor_hay_bale'
  | 'decor_stone_lantern'
  | 'decor_scarecrow'
  | 'decor_fountain';

export type PlacementKind =
  | 'farmhouse'
  | 'well'
  | 'broken_barn'
  | 'repaired_barn'
  | 'shed'
  | 'dirt_plot'
  | 'sprinkler'
  | DecorKind;

export interface FarmBeautySnapshot {
  beautyScore: number;
  xpBonusPct: number;
  scarecrowCount: number;
}

export interface BuyDecorResponse {
  profile: ProfileSnapshot;
  placementId: string;
  decorKind: DecorKind;
}

export interface VillagerVisitorSnapshot {
  id: string;
  villagerId: string;
  name: string;
  emoji: string;
  accentHex: string;
  dialogue: string;
  itemKey: string;
  quantity: number;
  rewardBucks: number;
  rewardXp: number;
  arrivedAtMs: number;
  expiresAtMs: number;
  remainingSeconds: number;
}

export interface FulfillVisitorResponse {
  profile: ProfileSnapshot;
  rewardBucks: number;
  rewardXp: number;
}

export interface RoadsideListingSnapshot {
  slotIndex: number;
  itemKey: string;
  quantity: number;
  pricePerUnitBucks: number;
  totalBucks: number;
  listedAtMs: number;
  sellsAtMs: number;
  status: 'listed' | 'sold';
  remainingSeconds: number;
}

export interface CollectStandResponse {
  profile: ProfileSnapshot;
  bucksGained: number;
  itemKey: string;
  quantity: number;
}

export type WorldEventType = 'rain_cloud' | 'traveling_merchant' | 'crow_raid';

export interface MerchantOfferSnapshot {
  id: string;
  title: string;
  costBucks: number;
  rewards: Array<{ itemKey: string; quantity: number }>;
  purchased: boolean;
}

export interface WorldEventSnapshot {
  id: string;
  eventType: WorldEventType;
  title: string;
  description: string;
  startsAtMs: number;
  expiresAtMs: number;
  remainingSeconds: number;
  offers?: MerchantOfferSnapshot[];
}

export interface ClaimWorldEventResponse {
  profile: ProfileSnapshot;
  eventType: WorldEventType;
  waterGained: number;
  bucksGained: number;
  xpGained: number;
  scarecrowAutoRepelled: boolean;
}

export interface BuyMerchantOfferResponse {
  profile: ProfileSnapshot;
  offerId: string;
  bucksSpent: number;
}

export interface GridFootprint {
  footprintW: number;
  footprintD: number;
}

export interface GridPlacement extends GridFootprint {
  id: string;
  kind: PlacementKind;
  gridX: number;
  gridZ: number;
  rotation: GridRotation;
  zoneId?: ZoneId;
  movable: boolean;
}

export interface PlacementRecord extends GridPlacement {}

export interface ZoneDefinition {
  id: ZoneId;
  label: string;
  specialty: string;
  unlockedByDefault: boolean;
  unlockLevel: number;
  unlockBucks: number;
  unlockWood: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ForestTreePlacement {
  id: string;
  gridX: number;
  gridZ: number;
  scale: number;
}

export interface StarterPlotState {
  id: string;
  label: string;
  gridX: number;
  gridZ: number;
  stage: PlotCropStage;
}

export interface StarterHudState {
  level: number;
  water: number;
  farmBucks: number;
  harvestGold: number;
  wood: number;
  wheatSeeds: number;
  shedUsed: number;
  shedCapacity: number;
  barnRepaired: boolean;
}

export interface CropConfig {
  id: CropId;
  name: string;
  unlockLevel: number;
  seedCostBucks: number;
  waterCost: number;
  growthSeconds: number;
  minYield: number;
  maxYield: number;
  shedSlotsPerUnit: number;
  unwateredGraceSeconds: number;
  matureGraceSeconds: number;
  sellBucksPerUnit: number;
  sellGoldPerUnit: number;
  xpPerHarvest: number;
}

export interface ShedUpgradeTier {
  tier: number;
  capacity: number;
  costBucks: number;
  costWood: number;
}

export interface ProfileSummary {
  id: string;
  name: string;
  level: number;
  water: number;
  farmBucks: number;
  harvestGold: number;
  wood: number;
  barnRepaired: boolean;
  updatedAtMs: number;
}

export interface PlotSnapshot {
  plotId: string;
  gridX: number;
  gridZ: number;
  cropId: CropId | null;
  plantedAtMs: number | null;
  wateredAtMs: number | null;
  waterSpent: number;
  stage: PlotCropStage;
  matureAtMs: number | null;
  witherAtMs: number | null;
  progress: number;
  remainingSeconds: number;
}

export interface ForestTreeSnapshot {
  treeId: string;
  gridX: number;
  gridZ: number;
  scale: number;
  choppedAtMs: number | null;
  respawnAtMs: number | null;
  isStanding: boolean;
}

export type AutoPlantMode = 'none' | 'same' | 'selected';

export interface SprinklerSnapshot {
  sprinklerId: string;
  gridX: number;
  gridZ: number;
  waterStored: number;
  insufficientWater: boolean;
}

export type PlayableMinigameId =
  | 'rain_catcher'
  | 'well_pump'
  | 'crow_scare'
  | 'whack_a_mole'
  | 'farm_memory'
  | 'crop_crush';

export interface StartMinigameResponse {
  roundId: string;
  gameId: PlayableMinigameId;
  startedAtMs: number;
  minDurationSeconds: number;
}

export type GeoRpmTier = 'tier1' | 'tier2' | 'tier3';

export type AdPurpose = 'minigame_2x' | 'rainstorm_boost' | 'wheel_spin';

export interface MinigameMetaSnapshot {
  geoTier: GeoRpmTier;
  featuredGameId: PlayableMinigameId;
  firstPlayBonusAvailable: boolean;
  personalBests: Partial<Record<PlayableMinigameId, number>>;
}

export interface StartAdResponse {
  token: string;
  purpose: AdPurpose;
  provider: string;
  watchSeconds: number;
  issuedAtMs: number;
}

export interface Claim2xVideoResponse {
  profile: ProfileSnapshot;
  bonusWaterGained: number;
}

export interface CompleteMinigameResponse {
  profile: ProfileSnapshot;
  roundId: string;
  waterGained: number;
  bucksGained: number;
  baseBucks: number;
  firstPlayBonusBucks: number;
  featuredBonusBucks: number;
  geoTier: GeoRpmTier;
  personalBest: number;
  isNewBest: boolean;
  canClaim2xVideo: boolean;
}

export interface ProfileSnapshot {
  id: string;
  name: string;
  xp: number;
  level: number;
  nextLevelXp: number | null;
  water: number;
  backedWaterBalance: number;
  backedWaterSpent: number;
  farmBucks: number;
  harvestGold: number;
  goldMintedTotal: number;
  goldMintBudgetRemaining: number;
  pendingGold: number;
  wood: number;
  woodpileCapacity: number;
  shedTier: number;
  shedUsed: number;
  shedCapacity: number;
  barnRepaired: boolean;
  autoHarvest: boolean;
  autoPlantMode: AutoPlantMode;
  autoPlantCropId: CropId | null;
  unlockedZones: ZoneId[];
  placements: PlacementRecord[];
  plots: PlotSnapshot[];
  sprinklers: SprinklerSnapshot[];
  forestTrees: ForestTreeSnapshot[];
  inventory: Record<string, number>;
  truckOrders: TruckOrderSnapshot[];
  boatContract: BoatContractSnapshot;
  minigameRoundsToday: number;
  minigameDailyCap: number;
  nextMinigameAvailableAtMs: number | null;
  minigameMeta: MinigameMetaSnapshot;
  rainstormBoost: RainstormBoostSnapshot;
  farmBeauty: FarmBeautySnapshot;
  visitors: VillagerVisitorSnapshot[];
  roadsideStand: RoadsideListingSnapshot[];
  worldEvent: WorldEventSnapshot | null;
  offlineSummary: OfflineSummarySnapshot | null;
  harvestWheel: HarvestWheelSnapshot;
  mysteryCrate: MysteryCrateSnapshot;
  cosmetics: FarmerCosmeticsSnapshot;
  monetization: MonetizationSnapshot;
  fishing: FishingSnapshot;
  seasonalEvent: SeasonalEventSnapshot;
  rainBarrel: RainBarrelSnapshot;
  quests: QuestStateSnapshot;
  buildings: BuildingSnapshot[];
  animalPens: AnimalPenSnapshot[];
  orchardTrees: OrchardTreeSnapshot[];
  tools: ToolTiersSnapshot;
  quarry: QuarryStatusSnapshot;
  orderStreak: number;
  serverTimeMs: number;
}

export type BuildingKind =
  | 'sawmill'
  | 'feed_mill'
  | 'bakery'
  | 'preserves_kitchen'
  | 'loom'
  | 'dairy';

export type AnimalPenKind = 'chicken_coop' | 'pig_pen' | 'sheep_pasture' | 'cow_stall';

export type OrchardTreeKind = 'apple' | 'cherry';

export type OrchardTreeStatus = 'dry' | 'growing' | 'ready';

export interface OrchardTreeSnapshot {
  id: string;
  slotIndex: number;
  kind: OrchardTreeKind;
  status: OrchardTreeStatus;
  wateredAtMs: number | null;
  readyAtMs: number | null;
  remainingSeconds: number;
}

export interface PlantOrchardResponse {
  profile: ProfileSnapshot;
  treeId: string;
}

export interface HarvestOrchardResponse {
  profile: ProfileSnapshot;
  fruitItemKey: string;
  quantity: number;
  xpGained: number;
}

export type ToolKind = 'hoe' | 'can' | 'axe';

export interface ToolTiersSnapshot {
  hoeTier: number;
  canTier: number;
  axeTier: number;
}

export interface QuarryStatusSnapshot {
  unlocked: boolean;
  unlockLevel: number;
  lastMinedAtMs: number | null;
  cooldownRemainingSeconds: number;
  canMine: boolean;
  ironUnlocked: boolean;
  goldUnlocked: boolean;
}

export interface MineQuarryResponse {
  profile: ProfileSnapshot;
  stoneGained: number;
  ironGained: number;
  goldOreGained: number;
  xpGained: number;
}

export interface UpgradeToolResponse {
  profile: ProfileSnapshot;
  toolKind: ToolKind;
  newTier: number;
}

export type ProductionJobStatus = 'queued' | 'in_progress' | 'ready';

export type AnimalPenStatus = 'idle' | 'producing' | 'ready' | 'dormant';

export interface AnimalPenSnapshot {
  kind: AnimalPenKind;
  built: boolean;
  animalCount: number;
  maxAnimals: number;
  status: AnimalPenStatus;
  fedAtMs: number | null;
  readyAtMs: number | null;
  dormantAtMs: number | null;
  remainingSeconds: number;
}

export interface ProductionJobSnapshot {
  id: string;
  buildingKind: BuildingKind;
  recipeId: string;
  outputItemKey: string;
  outputQty: number;
  startedAtMs: number;
  completesAtMs: number;
  status: ProductionJobStatus;
  remainingSeconds: number;
}

export interface BuildingSnapshot {
  kind: BuildingKind;
  built: boolean;
  queueSlots: number;
  jobs: ProductionJobSnapshot[];
}

export interface RainBarrelTierConfig {
  tier: number;
  capacity: number;
  regenSecondsPerWater: number;
  costBucks: number;
  costWood: number;
}

export interface RainBarrelSnapshot {
  tier: number;
  maxTier: number;
  storedWater: number;
  capacity: number;
  regenSecondsPerWater: number;
  secondsToNextWater: number;
  nextUpgradeCostBucks: number | null;
  nextUpgradeCostWood: number | null;
}

export interface OrderItemSpec {
  itemKey: string;
  cropId: CropId | null;
  label: string;
  requiredQty: number;
  deliveredQty: number;
  embeddedWaterPerUnit: number;
}

export interface TruckOrderSnapshot {
  id: string;
  slotIndex: number;
  buyerName: string;
  isPremium: boolean;
  items: OrderItemSpec[];
  embeddedWater: number;
  rewardBucks: number;
  rewardGold: number;
  rewardXp: number;
  status: 'open' | 'loading';
  createdAtMs: number;
}

export interface BoatCrateSnapshot {
  crateIndex: number;
  itemKey: string;
  cropId: CropId | null;
  label: string;
  requiredQty: number;
  deliveredQty: number;
  embeddedWaterPerUnit: number;
  crateRewardBucks: number;
  crateRewardXp: number;
  filled: boolean;
}

export interface BoatContractSnapshot {
  id: string;
  weekNumber: number;
  title: string;
  status: 'docked' | 'away';
  crates: BoatCrateSnapshot[];
  embeddedWater: number;
  completionBonusBucks: number;
  completionBonusGold: number;
  completionBonusXp: number;
  expiresAtMs: number;
  nextArrivalAtMs: number | null;
}

export interface DeliverTruckOrderResult {
  profile: ProfileSnapshot;
  completed: boolean;
  truckDeparted: boolean;
  deliveredUnits: number;
  rewardBucks: number;
  rewardGold: number;
  rewardXp: number;
  hotStreakBonus?: boolean;
}

export interface LoadBoatCrateResult {
  profile: ProfileSnapshot;
  crateIndex: number;
  deliveredUnits: number;
  crateFilled: boolean;
  boatDeparted: boolean;
  bucksGained: number;
  goldGained: number;
  xpGained: number;
}

export interface UpdateAutoFarmRequest {
  autoHarvest?: boolean;
  autoPlantMode?: AutoPlantMode;
  autoPlantCropId?: CropId | null;
}

export interface AutoFarmHarvestedDetail {
  plotId: string;
  cropId: CropId;
  quantity: number;
  xpGained: number;
  replantedCropId: CropId | null;
}

export interface AutoFarmRunResult {
  profile: ProfileSnapshot;
  harvestedCount: number;
  plantedCount: number;
  shedFull: boolean;
  outOfSeeds: boolean;
  harvestedDetails: AutoFarmHarvestedDetail[];
}

export interface HarvestPlotResult {
  profile: ProfileSnapshot;
  harvested: {
    cropId: CropId;
    quantity: number;
    xpGained: number;
    goldenHarvest: boolean;
    bonusBucks: number;
  };
}

export type PlotBatchActionKind = 'plant' | 'water' | 'harvest' | 'compost';

export interface PlotBatchAction {
  plotId: string;
  action: PlotBatchActionKind;
  cropId?: CropId;
}

export interface PlotBatchItemResult {
  plotId: string;
  action: PlotBatchActionKind;
  ok: boolean;
  errorCode?: string;
  message?: string;
  harvested?: {
    cropId: CropId;
    quantity: number;
    xpGained: number;
    goldenHarvest: boolean;
    bonusBucks: number;
  };
}

export interface PlotBatchResponse {
  profile: ProfileSnapshot;
  results: PlotBatchItemResult[];
  succeededCount: number;
  failedCount: number;
}

export interface OfflineSummarySnapshot {
  awaySeconds: number;
  cropsMatured: number;
  cropsWithered: number;
  productionReady: number;
  animalsReady: number;
  animalsDormant: number;
  orchardReady: number;
  standSoldCount: number;
  standSoldBucks: number;
  rainBarrelStoredWater: number;
  rainBarrelCapacity: number;
}

export interface DevPatchProfileRequest {
  water?: number;
  farmBucks?: number;
  harvestGold?: number;
  wood?: number;
  xp?: number;
  level?: number;
  shedTier?: number;
  barnRepaired?: boolean;
  wheatSeeds?: number;
  crops?: Partial<Record<CropId, number>>;
  fastForwardSeconds?: number;
  simulateOfflineSeconds?: number;
  geoTier?: GeoRpmTier;
  triggerWorldEvent?: WorldEventType;
}

export interface BoostWindow {
  startMs: number;
  endMs: number;
  multiplier: number;
}

export interface RainstormBoostSnapshot {
  active: boolean;
  multiplier: number;
  endsAtMs: number | null;
  remainingSeconds: number;
  maxStackSeconds: number;
  windows: BoostWindow[];
}

export interface ActivateRainstormResponse {
  profile: ProfileSnapshot;
  addedSeconds: number;
  endsAtMs: number;
}

export interface SeedStack {
  cropId: CropId;
  quantity: number;
  stackIndex: number;
}

export interface LayoutPlacementUpdate {
  id: string;
  gridX: number;
  gridZ: number;
  rotation: GridRotation;
}

export interface SaveLayoutRequest {
  placements: LayoutPlacementUpdate[];
}

export type HarvestWheelSpinMode = 'free' | 'ad';

export type HarvestWheelRewardType = 'water' | 'bucks' | 'seed' | 'rainstorm';

export interface HarvestWheelSegmentDef {
  id: string;
  label: string;
  weight: number;
  rewardType: HarvestWheelRewardType;
  amount: number;
  cropId?: CropId;
  colorHex: string;
}

export interface HarvestWheelSnapshot {
  freeCooldownSeconds: number;
  freeReady: boolean;
  freeNextAtMs: number | null;
  freeRemainingSeconds: number;
  adSpinsToday: number;
  adDailyCap: number;
  adSpinsRemaining: number;
  segments: HarvestWheelSegmentDef[];
}

export interface SpinWheelResponse {
  profile: ProfileSnapshot;
  mode: HarvestWheelSpinMode;
  segment: HarvestWheelSegmentDef;
  rewardLabel: string;
}

export type CrateRarity = 'common' | 'uncommon' | 'rare' | 'epic';

export type MysteryCrateRewardType = 'water' | 'bucks' | 'seed' | 'rainstorm' | 'cosmetic';

export interface MysteryCrateDropDef {
  id: string;
  label: string;
  rarity: CrateRarity;
  weight: number;
  rewardType: MysteryCrateRewardType;
  amount: number;
  cropId?: CropId;
  cosmeticId?: string;
}

export interface MysteryCrateSnapshot {
  costBucks: number;
  pityCounter: number;
  pityThreshold: number;
  drops: MysteryCrateDropDef[];
}

export interface OpenCrateResponse {
  profile: ProfileSnapshot;
  drop: MysteryCrateDropDef;
  pityTriggered: boolean;
  rewardLabel: string;
}

export type FarmerCosmeticSlot = 'hat' | 'shirt';

export interface FarmerCosmeticDef {
  id: string;
  slot: FarmerCosmeticSlot;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  unlockHint: string;
  starter?: boolean;
  requiredLevel?: number;
  cosmeticKey?: string;
}

export interface FarmerCosmeticItemSnapshot extends FarmerCosmeticDef {
  unlocked: boolean;
}

export interface FarmerCosmeticsSnapshot {
  equippedHatId: string;
  equippedShirtId: string;
  farmSignText: string;
  hats: FarmerCosmeticItemSnapshot[];
  shirts: FarmerCosmeticItemSnapshot[];
}

export interface UpdateCosmeticsRequest {
  hatId?: string;
  shirtId?: string;
  farmSignText?: string;
}

export interface UpdateCosmeticsResponse {
  profile: ProfileSnapshot;
}

export type OfferwallProviderId =
  | 'torox'
  | 'lootably'
  | 'timewall'
  | 'cpx_research'
  | 'bitlabs';

export type OfferwallProviderCategory = 'offerwall' | 'survey' | 'microtasks';

export interface OfferwallProviderDef {
  id: OfferwallProviderId;
  name: string;
  category: OfferwallProviderCategory;
  waterPerUsd: number;
  bonusBucksPerUsd: number;
  description: string;
}

export interface OfferwallPostbackPayload {
  provider: OfferwallProviderId;
  profileId: string;
  transactionId: string;
  revenueUsd: number;
  offerTitle?: string;
  timestampMs: number;
  signature: string;
}

export interface OfferwallPostbackRecord {
  transactionId: string;
  provider: OfferwallProviderId;
  offerTitle: string;
  revenueUsd: number;
  waterCredited: number;
  bucksBonus: number;
  isPendingEligible: boolean;
  createdAtMs: number;
}

export interface PendingGoldLotSnapshot {
  id: string;
  amountGold: number;
  sourceTransactionId: string | null;
  createdAtMs: number;
  clearsAtMs: number;
  remainingSeconds: number;
}

export type PayoutMethod =
  | 'crypto_faucetpay'
  | 'crypto_usdc_polygon'
  | 'paypal'
  | 'gift_card';

export type WithdrawalStatus = 'pending_review' | 'approved' | 'rejected';

export interface WithdrawalRecord {
  id: string;
  profileId: string;
  method: PayoutMethod;
  destination: string;
  amountGold: number;
  amountUsd: number;
  status: WithdrawalStatus;
  createdAtMs: number;
  reviewedAtMs: number | null;
  reviewNote: string | null;
}

export interface CircuitBreakerSnapshot {
  revenue24hUsd: number;
  withdrawals24hUsd: number;
  maxWithdrawals24hUsd: number;
  utilizationPct: number;
  paused: boolean;
  thresholdRatio: number;
}

export interface MonetizationSnapshot {
  accountBound: boolean;
  boundEmail: string | null;
  providers: OfferwallProviderDef[];
  recentPostbacks: OfferwallPostbackRecord[];
  pendingGoldLots: PendingGoldLotSnapshot[];
  withdrawals: WithdrawalRecord[];
  circuitBreaker: CircuitBreakerSnapshot;
}

export interface OfferwallPostbackResponse {
  profile: ProfileSnapshot;
  postback: OfferwallPostbackRecord;
}

export interface SimulateOfferwallRequest {
  provider: OfferwallProviderId;
  revenueUsd: number;
  offerTitle?: string;
}

export interface BindAccountRequest {
  email: string;
  password: string;
}

export interface BindAccountResponse {
  profile: ProfileSnapshot;
  email: string;
}

export interface AuthLoginRequest {
  email: string;
  password: string;
}

export interface AuthLoginResponse {
  profileId: string;
  email: string;
  boundAtMs: number;
}

export interface ConvertGoldToBucksRequest {
  amountGold: number;
  source?: 'available' | 'pending';
}

export interface ConvertGoldToBucksResponse {
  profile: ProfileSnapshot;
  goldConverted: number;
  bucksGained: number;
}

export interface RequestWithdrawalRequest {
  method: PayoutMethod;
  destination: string;
  amountGold: number;
  idempotencyKey?: string;
}

export interface RequestWithdrawalResponse {
  profile: ProfileSnapshot;
  withdrawal: WithdrawalRecord;
}

export interface AdminReviewWithdrawalRequest {
  decision: 'approve' | 'reject';
  note?: string;
}

export interface AdminReviewWithdrawalResponse {
  withdrawal: WithdrawalRecord;
  circuitBreaker: CircuitBreakerSnapshot;
}

export type FishingCatchId =
  | 'river_perch'
  | 'brook_trout'
  | 'driftwood_log'
  | 'sunken_chest'
  | 'tangled_weed';

export interface FishingCatchDef {
  id: FishingCatchId;
  label: string;
  weight: number;
  baseBucks: number;
  baseXp: number;
  wood: number;
}

export interface FishingSnapshot {
  cooldownSeconds: number;
  ready: boolean;
  remainingSeconds: number;
  castsToday: number;
  dailyCap: number;
  castsRemaining: number;
  table: FishingCatchDef[];
}

export interface CastFishingResponse {
  profile: ProfileSnapshot;
  catchItem: FishingCatchDef;
  timingScore: number;
  bucksGained: number;
  xpGained: number;
  woodGained: number;
}

export type SeasonalThemeId =
  | 'spring_blossom'
  | 'summer_berry'
  | 'autumn_harvest'
  | 'winter_frost';

export interface SeasonalTierDef {
  tierIndex: number;
  label: string;
  requiredPoints: number;
  rewardBucks: number;
  rewardFreeWater: number;
  rewardSeedCropId: CropId;
  rewardSeedQty: number;
  claimed: boolean;
}

export interface SeasonalEventSnapshot {
  weekKey: string;
  themeId: SeasonalThemeId;
  title: string;
  subtitle: string;
  points: number;
  endsAtMs: number;
  remainingSeconds: number;
  tiers: SeasonalTierDef[];
}

export interface ClaimSeasonalTierResponse {
  profile: ProfileSnapshot;
  tierIndex: number;
  rewardBucks: number;
  rewardFreeWater: number;
  rewardSeedCropId: CropId;
  rewardSeedQty: number;
}
