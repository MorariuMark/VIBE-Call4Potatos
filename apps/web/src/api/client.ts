import type {
  ActivateRainstormResponse,
  AdminReviewWithdrawalRequest,
  AdminReviewWithdrawalResponse,
  AdPurpose,
  AuthLoginRequest,
  AuthLoginResponse,
  AutoFarmRunResult,
  AnimalPenKind,
  BindAccountRequest,
  BindAccountResponse,
  BuildingKind,
  BuyDecorResponse,
  BuyMerchantOfferResponse,
  CastFishingResponse,
  CircuitBreakerSnapshot,
  Claim2xVideoResponse,
  ClaimSeasonalTierResponse,
  ClaimWorldEventResponse,
  CollectStandResponse,
  CompleteMinigameResponse,
  ConvertGoldToBucksRequest,
  ConvertGoldToBucksResponse,
  CropId,
  DecorKind,
  DeliverTruckOrderResult,
  DevPatchProfileRequest,
  FulfillVisitorResponse,
  HarvestOrchardResponse,
  HarvestPlotResult,
  HarvestWheelSpinMode,
  LayoutPlacementUpdate,
  LoadBoatCrateResult,
  MineQuarryResponse,
  OfferwallPostbackResponse,
  OpenCrateResponse,
  OrchardTreeKind,
  PlantOrchardResponse,
  PlotBatchAction,
  PlotBatchResponse,
  ProfileSnapshot,
  ProfileSummary,
  QuestReward,
  RequestWithdrawalRequest,
  RequestWithdrawalResponse,
  SimulateOfferwallRequest,
  SpinWheelResponse,
  StartAdResponse,
  StartMinigameResponse,
  ToolKind,
  UpdateAutoFarmRequest,
  UpdateCosmeticsRequest,
  UpdateCosmeticsResponse,
  UpgradeToolResponse,
  WithdrawalRecord,
  WithdrawalStatus,
  ZoneId,
} from '@valleyyield/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(data.error ?? 'API_ERROR'),
      String(data.message ?? `Request failed (${res.status})`),
    );
  }
  return data as T;
}

export const apiClient = {
  health: () => request<{ ok: boolean; devToolsEnabled: boolean }>('/api/health'),
  listProfiles: () => request<{ profiles: ProfileSummary[] }>('/api/profiles'),
  createProfile: (name: string) =>
    request<{ profile: ProfileSnapshot }>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  getProfile: (id: string) => request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}`),
  resetProfile: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/reset`, { method: 'POST' }),
  deleteProfile: (id: string) =>
    request<{ ok: boolean; profiles: ProfileSummary[] }>(`/api/profiles/${id}`, {
      method: 'DELETE',
    }),
  buySeeds: (id: string, cropId: CropId, quantity: number) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/seeds/buy`, {
      method: 'POST',
      body: JSON.stringify({ cropId, quantity }),
    }),
  plantCrop: (id: string, plotId: string, cropId: CropId) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/plots/${plotId}/plant`, {
      method: 'POST',
      body: JSON.stringify({ cropId }),
    }),
  waterPlot: (id: string, plotId: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/plots/${plotId}/water`, {
      method: 'POST',
    }),
  harvestPlot: (id: string, plotId: string) =>
    request<HarvestPlotResult>(`/api/profiles/${id}/plots/${plotId}/harvest`, { method: 'POST' }),
  compostPlot: (id: string, plotId: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/plots/${plotId}/compost`, {
      method: 'POST',
    }),
  runPlotBatch: (id: string, actions: PlotBatchAction[]) =>
    request<PlotBatchResponse>(`/api/profiles/${id}/plots/batch`, {
      method: 'POST',
      body: JSON.stringify({ actions }),
    }),
  sellCrop: (id: string, cropId: CropId, quantity: number, currency: 'bucks' | 'gold') =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/inventory/sell`, {
      method: 'POST',
      body: JSON.stringify({ cropId, quantity, currency }),
    }),
  sellItem: (id: string, itemKey: string, quantity: number, currency: 'bucks' | 'gold') =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/inventory/sell`, {
      method: 'POST',
      body: JSON.stringify({ itemKey, quantity, currency }),
    }),
  convertCropToSeeds: (id: string, cropId: CropId, batches: number) =>
    request<{ profile: ProfileSnapshot; cropsConsumed: number; seedsProduced: number }>(
      `/api/profiles/${id}/inventory/convert-seeds`,
      {
        method: 'POST',
        body: JSON.stringify({ cropId, batches }),
      },
    ),
  chopTree: (id: string, treeId: string) =>
    request<{ profile: ProfileSnapshot; woodGained: number }>(
      `/api/profiles/${id}/forest/${treeId}/chop`,
      { method: 'POST' },
    ),
  upgradeShed: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/shed/upgrade`, { method: 'POST' }),
  repairBarn: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/barn/repair`, { method: 'POST' }),
  saveLayout: (id: string, placements: LayoutPlacementUpdate[]) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/layout`, {
      method: 'POST',
      body: JSON.stringify({ placements }),
    }),
  unlockZone: (id: string, zoneId: ZoneId) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/zones/unlock`, {
      method: 'POST',
      body: JSON.stringify({ zoneId }),
    }),
  buyPlot: (id: string, gridX?: number, gridZ?: number) =>
    request<{ profile: ProfileSnapshot; newPlotId: string; costBucks: number }>(
      `/api/profiles/${id}/plots/buy`,
      {
        method: 'POST',
        body: JSON.stringify(
          gridX !== undefined && gridZ !== undefined ? { gridX, gridZ } : {},
        ),
      },
    ),
  buySprinkler: (id: string, gridX?: number, gridZ?: number, initialWater = 0) =>
    request<{ profile: ProfileSnapshot; newSprinklerId: string; costBucks: number }>(
      `/api/profiles/${id}/sprinklers/buy`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...(gridX !== undefined && gridZ !== undefined ? { gridX, gridZ } : {}),
          initialWater,
        }),
      },
    ),
  fillSprinkler: (id: string, sprinklerId: string, amount: number) =>
    request<{ profile: ProfileSnapshot }>(
      `/api/profiles/${id}/sprinklers/${sprinklerId}/fill`,
      {
        method: 'POST',
        body: JSON.stringify({ amount }),
      },
    ),
  startWellMinigame: (id: string, gameId: string) =>
    request<StartMinigameResponse>(`/api/profiles/${id}/minigames/start`, {
      method: 'POST',
      body: JSON.stringify({ gameId }),
    }),
  completeWellMinigame: (id: string, roundId: string, score?: number) =>
    request<CompleteMinigameResponse>(`/api/profiles/${id}/minigames/well/complete`, {
      method: 'POST',
      body: JSON.stringify(score !== undefined ? { roundId, score } : { roundId }),
    }),
  collectRainBarrel: (id: string) =>
    request<{ profile: ProfileSnapshot; waterCollected: number }>(
      `/api/profiles/${id}/rain-barrel/collect`,
      { method: 'POST' },
    ),
  upgradeRainBarrel: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/rain-barrel/upgrade`, {
      method: 'POST',
    }),
  claimQuest: (id: string, questId: string, periodKey?: string) =>
    request<{ profile: ProfileSnapshot; reward: QuestReward }>(
      `/api/profiles/${id}/quests/${questId}/claim`,
      {
        method: 'POST',
        body: JSON.stringify(periodKey ? { periodKey } : {}),
      },
    ),
  skipTutorial: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/tutorial/skip`, {
      method: 'POST',
    }),
  claimDailyStreak: (id: string) =>
    request<{ profile: ProfileSnapshot; day: number; reward: { label: string } }>(
      `/api/profiles/${id}/daily-streak/claim`,
      { method: 'POST' },
    ),
  updateAutoFarmSettings: (id: string, settings: UpdateAutoFarmRequest) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/auto-farm`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  runAutoFarm: (id: string) =>
    request<AutoFarmRunResult>(`/api/profiles/${id}/auto-farm/run`, {
      method: 'POST',
    }),
  deliverTruckOrder: (id: string, orderId: string, itemKey?: string) =>
    request<DeliverTruckOrderResult>(`/api/profiles/${id}/orders/${orderId}/deliver`, {
      method: 'POST',
      body: JSON.stringify(itemKey ? { itemKey } : {}),
    }),
  rerollTruckOrder: (id: string, orderId: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/orders/${orderId}/reroll`, {
      method: 'POST',
    }),
  loadBoatCrate: (id: string, crateIndex: number) =>
    request<LoadBoatCrateResult>(`/api/profiles/${id}/boat/crates/${crateIndex}/load`, {
      method: 'POST',
    }),
  buildBuilding: (id: string, kind: BuildingKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/buildings/${kind}/build`, {
      method: 'POST',
    }),
  upgradeBuildingSlots: (id: string, kind: BuildingKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/buildings/${kind}/upgrade-slots`, {
      method: 'POST',
    }),
  startProductionJob: (id: string, kind: BuildingKind, recipeId: string) =>
    request<{ profile: ProfileSnapshot; jobId: string }>(`/api/profiles/${id}/buildings/${kind}/jobs`, {
      method: 'POST',
      body: JSON.stringify({ recipeId }),
    }),
  collectProductionJob: (id: string, jobId: string) =>
    request<{ profile: ProfileSnapshot; outputItemKey: string; quantity: number; xpGained: number }>(
      `/api/profiles/${id}/jobs/${jobId}/collect`,
      { method: 'POST' },
    ),
  buildAnimalPen: (id: string, penKind: AnimalPenKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/animals/${penKind}/build`, {
      method: 'POST',
    }),
  buyAnimal: (id: string, penKind: AnimalPenKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/animals/${penKind}/buy-animal`, {
      method: 'POST',
    }),
  feedAnimalPen: (id: string, penKind: AnimalPenKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/animals/${penKind}/feed`, {
      method: 'POST',
    }),
  collectAnimalPen: (id: string, penKind: AnimalPenKind) =>
    request<{ profile: ProfileSnapshot; productItemKey: string; quantity: number; xpGained: number }>(
      `/api/profiles/${id}/animals/${penKind}/collect`,
      { method: 'POST' },
    ),
  reviveAnimalPen: (id: string, penKind: AnimalPenKind) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/animals/${penKind}/revive`, {
      method: 'POST',
    }),
  mineQuarry: (id: string) =>
    request<MineQuarryResponse>(`/api/profiles/${id}/quarry/mine`, {
      method: 'POST',
    }),
  upgradeTool: (id: string, toolKind: ToolKind) =>
    request<UpgradeToolResponse>(`/api/profiles/${id}/forge/upgrade-tool`, {
      method: 'POST',
      body: JSON.stringify({ toolKind }),
    }),
  plantOrchardTree: (id: string, treeKind: OrchardTreeKind) =>
    request<PlantOrchardResponse>(`/api/profiles/${id}/orchard/plant`, {
      method: 'POST',
      body: JSON.stringify({ treeKind }),
    }),
  waterOrchardTree: (id: string, treeId: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/orchard/${treeId}/water`, {
      method: 'POST',
    }),
  harvestOrchardTree: (id: string, treeId: string) =>
    request<HarvestOrchardResponse>(`/api/profiles/${id}/orchard/${treeId}/harvest`, {
      method: 'POST',
    }),
  startAdVideo: (id: string, purpose: AdPurpose, roundId?: string) =>
    request<StartAdResponse>(`/api/profiles/${id}/ads/start`, {
      method: 'POST',
      body: JSON.stringify(roundId ? { purpose, roundId } : { purpose }),
    }),
  claim2xVideoBonus: (id: string, roundId: string, adToken: string) =>
    request<Claim2xVideoResponse>(`/api/profiles/${id}/ads/claim-2x`, {
      method: 'POST',
      body: JSON.stringify({ roundId, adToken }),
    }),
  activateRainstorm: (id: string, adToken: string) =>
    request<ActivateRainstormResponse>(`/api/profiles/${id}/rainstorm/activate`, {
      method: 'POST',
      body: JSON.stringify({ adToken }),
    }),
  buyDecor: (id: string, decorKind: DecorKind, gridX?: number, gridZ?: number) =>
    request<BuyDecorResponse>(`/api/profiles/${id}/decor/buy`, {
      method: 'POST',
      body: JSON.stringify(
        gridX !== undefined && gridZ !== undefined ? { decorKind, gridX, gridZ } : { decorKind },
      ),
    }),
  fulfillVisitor: (id: string, visitorId: string) =>
    request<FulfillVisitorResponse>(`/api/profiles/${id}/visitors/${visitorId}/fulfill`, {
      method: 'POST',
    }),
  dismissVisitor: (id: string, visitorId: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/visitors/${visitorId}/dismiss`, {
      method: 'POST',
    }),
  listStandItem: (
    id: string,
    slotIndex: number,
    itemKey: string,
    quantity: number,
    pricePerUnitBucks: number,
  ) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/stand/list`, {
      method: 'POST',
      body: JSON.stringify({ slotIndex, itemKey, quantity, pricePerUnitBucks }),
    }),
  collectStandSlot: (id: string, slotIndex: number) =>
    request<CollectStandResponse>(`/api/profiles/${id}/stand/${slotIndex}/collect`, {
      method: 'POST',
    }),
  cancelStandSlot: (id: string, slotIndex: number) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/stand/${slotIndex}/cancel`, {
      method: 'POST',
    }),
  claimWorldEvent: (id: string, eventId: string) =>
    request<ClaimWorldEventResponse>(`/api/profiles/${id}/events/${eventId}/claim`, {
      method: 'POST',
    }),
  buyMerchantOffer: (id: string, eventId: string, offerId: string) =>
    request<BuyMerchantOfferResponse>(`/api/profiles/${id}/events/${eventId}/merchant/buy`, {
      method: 'POST',
      body: JSON.stringify({ offerId }),
    }),
  ackOfflineSummary: (id: string) =>
    request<{ profile: ProfileSnapshot }>(`/api/profiles/${id}/offline-summary/ack`, {
      method: 'POST',
    }),
  spinWheel: (id: string, mode: HarvestWheelSpinMode, adToken?: string) =>
    request<SpinWheelResponse>(`/api/profiles/${id}/wheel/spin`, {
      method: 'POST',
      body: JSON.stringify(adToken ? { mode, adToken } : { mode }),
    }),
  openMysteryCrate: (id: string) =>
    request<OpenCrateResponse>(`/api/profiles/${id}/crates/open`, {
      method: 'POST',
    }),
  updateCosmetics: (id: string, body: UpdateCosmeticsRequest) =>
    request<UpdateCosmeticsResponse>(`/api/profiles/${id}/cosmetics/equip`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  devPatchProfile: (id: string, patch: DevPatchProfileRequest) =>
    request<{ profile: ProfileSnapshot }>(`/api/dev/profiles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  devSimulateOfferwall: (id: string, body: SimulateOfferwallRequest) =>
    request<OfferwallPostbackResponse>(`/api/dev/profiles/${id}/offerwall/simulate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  bindAccount: (id: string, body: BindAccountRequest) =>
    request<BindAccountResponse>(`/api/profiles/${id}/account/bind`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  loginAccount: (body: AuthLoginRequest) =>
    request<AuthLoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  convertGoldToBucks: (id: string, body: ConvertGoldToBucksRequest) =>
    request<ConvertGoldToBucksResponse>(`/api/profiles/${id}/gold/convert-to-bucks`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  requestWithdrawal: (id: string, body: RequestWithdrawalRequest) =>
    request<RequestWithdrawalResponse>(`/api/profiles/${id}/withdrawals`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  devListWithdrawals: (status?: WithdrawalStatus) =>
    request<{ withdrawals: WithdrawalRecord[]; circuitBreaker: CircuitBreakerSnapshot }>(
      status ? `/api/dev/withdrawals?status=${encodeURIComponent(status)}` : '/api/dev/withdrawals',
    ),
  devReviewWithdrawal: (withdrawalId: string, body: AdminReviewWithdrawalRequest) =>
    request<AdminReviewWithdrawalResponse>(`/api/dev/withdrawals/${withdrawalId}/review`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  castFishingLine: (id: string, timingScore: number) =>
    request<CastFishingResponse>(`/api/profiles/${id}/fishing/cast`, {
      method: 'POST',
      body: JSON.stringify({ timingScore }),
    }),
  claimSeasonalTier: (id: string, tierIndex: number) =>
    request<ClaimSeasonalTierResponse>(`/api/profiles/${id}/seasonal/claim`, {
      method: 'POST',
      body: JSON.stringify({ tierIndex }),
    }),
};
