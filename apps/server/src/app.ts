import cors from '@fastify/cors';
import {
  ANIMAL_PEN_DEFS,
  BUILDING_DEFS,
  ORCHARD_TREE_DEFS,
  TILE_SIZE,
  type AdPurpose,
  type AnimalPenKind,
  type BuildingKind,
  type DecorKind,
  type DevPatchProfileRequest,
  type HarvestWheelSpinMode,
  type OfferwallProviderId,
  type OrchardTreeKind,
  type PayoutMethod,
  type ToolKind,
  type UpdateAutoFarmRequest,
  type WithdrawalStatus,
} from '@valleyyield/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { defaultServerRuntime, type ServerRuntime } from './runtime.js';
import { openSqliteDatabase } from './db/sqlite.js';
import { StubAdProvider } from './repositories/AdProvider.js';
import { AuthRepository } from './repositories/AuthRepository.js';
import { DomainError, FarmRepository } from './repositories/FarmRepository.js';
import { MinigameRepository } from './repositories/MinigameRepository.js';
import { AnimalRepository } from './repositories/AnimalRepository.js';
import { OrchardRepository } from './repositories/OrchardRepository.js';
import { PlotBatchRepository } from './repositories/PlotBatchRepository.js';
import { ProductionRepository } from './repositories/ProductionRepository.js';
import { QuestRepository } from './repositories/QuestRepository.js';
import { RainBarrelRepository } from './repositories/RainBarrelRepository.js';
import { RainstormRepository } from './repositories/RainstormRepository.js';
import { RetentionRepository } from './repositories/RetentionRepository.js';
import { LivingValleyRepository } from './repositories/LivingValleyRepository.js';
import {
  MonetizationRepository,
  isValidOfferwallProvider,
  isValidPayoutMethod,
} from './repositories/MonetizationRepository.js';
import { StretchRepository } from './repositories/StretchRepository.js';
import { WorkshopRepository } from './repositories/WorkshopRepository.js';
import {
  assertCropId,
  assertGridCoord,
  assertGridRotation,
  assertNonEmptyString,
  assertNonNegativeFinite,
  assertPositiveFinite,
  assertPositiveInt,
  assertZoneId,
} from './validation.js';

export interface ServerOptions {
  dbPath: string;
  devToolsEnabled: boolean;
  logger?: boolean;
  runtime?: ServerRuntime;
}

export async function buildServer(options: ServerOptions): Promise<FastifyInstance> {
  const runtime = options.runtime ?? defaultServerRuntime;
  const db = openSqliteDatabase(options.dbPath);
  const repo = new FarmRepository(db, runtime);
  const minigameRepo = new MinigameRepository(db, repo, runtime);
  const plotBatchRepo = new PlotBatchRepository(db, repo, runtime);
  const rainBarrelRepo = new RainBarrelRepository(db, repo, runtime);
  const questRepo = new QuestRepository(db, repo, runtime);
  const productionRepo = new ProductionRepository(db, repo, runtime);
  const animalRepo = new AnimalRepository(db, repo, runtime);
  const workshopRepo = new WorkshopRepository(db, repo, runtime);
  const orchardRepo = new OrchardRepository(db, repo, runtime);
  const rainstormRepo = new RainstormRepository(db, repo, runtime);
  const retentionRepo = new RetentionRepository(db, repo, runtime);
  const livingValleyRepo = new LivingValleyRepository(db, repo, runtime);
  const authRepo = new AuthRepository(db, repo, runtime);
  const monetizationRepo = new MonetizationRepository(db, repo, runtime);
  const stretchRepo = new StretchRepository(db, repo, runtime);
  const adProvider = new StubAdProvider(db, runtime);

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, {
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.addHook('onClose', async () => {
    db.close();
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof DomainError) {
      return reply.status(err.statusCode).send({ error: err.code, message: err.message });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return reply.status(status).send({ error: 'INTERNAL_ERROR', message: msg });
  });

  app.get('/api/health', async () => ({
    ok: true,
    service: 'valleyyield-server',
    milestone: 'Phase 0',
    tileSize: TILE_SIZE,
    devToolsEnabled: options.devToolsEnabled,
    serverTime: new Date().toISOString(),
  }));

  app.get('/api/profiles', async () => ({
    profiles: repo.listProfiles(),
  }));

  app.post('/api/profiles', async (req) => {
    const body = (req.body ?? {}) as { name?: unknown };
    const name = body.name === undefined ? 'New Farm' : assertNonEmptyString(body.name, 'name', 32);
    return { profile: repo.createProfile(name) };
  });

  app.get('/api/profiles/:id', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: repo.getProfileSnapshot(id) };
  });

  app.post('/api/profiles/:id/reset', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: repo.resetProfile(id) };
  });

  app.delete('/api/profiles/:id', async (req) => {
    const { id } = req.params as { id: string };
    repo.deleteProfile(id);
    return { ok: true, profiles: repo.listProfiles() };
  });

  app.post('/api/profiles/:id/seeds/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { cropId?: unknown; quantity?: unknown };
    const cropId = assertCropId(body.cropId);
    const quantity = assertPositiveInt(body.quantity, 'quantity', 1000);
    return { profile: repo.buySeeds(id, cropId, quantity) };
  });

  app.post('/api/profiles/:id/plots/:plotId/plant', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    const body = (req.body ?? {}) as { cropId?: unknown };
    const cropId = assertCropId(body.cropId);
    return { profile: repo.plantCrop(id, plotId, cropId) };
  });

  app.post('/api/profiles/:id/plots/:plotId/water', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    return { profile: repo.waterPlot(id, plotId) };
  });

  app.post('/api/profiles/:id/plots/:plotId/harvest', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    const result = repo.harvestPlot(id, plotId);
    return {
      profile: result.snapshot,
      harvested: {
        cropId: result.cropId,
        quantity: result.quantity,
        xpGained: result.xpGained,
        goldenHarvest: result.goldenHarvest,
        bonusBucks: result.bonusBucks,
      },
    };
  });

  app.post('/api/profiles/:id/plots/:plotId/compost', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    return { profile: repo.compostPlot(id, plotId) };
  });

  app.post('/api/profiles/:id/plots/batch', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { actions?: unknown };
    if (!Array.isArray(body.actions) || body.actions.length === 0 || body.actions.length > 32) {
      throw new DomainError(400, 'INVALID_BATCH', 'actions must be an array of 1..32 items');
    }
    const actions = body.actions.map((entry) => {
      if (!entry || typeof entry !== 'object') {
        throw new DomainError(400, 'INVALID_BATCH', 'Invalid batch action entry');
      }
      const raw = entry as Record<string, unknown>;
      const plotId = assertNonEmptyString(raw.plotId, 'plotId', 64);
      if (
        raw.action !== 'plant' &&
        raw.action !== 'water' &&
        raw.action !== 'harvest' &&
        raw.action !== 'compost'
      ) {
        throw new DomainError(400, 'INVALID_BATCH_ACTION', 'action must be plant, water, harvest, or compost');
      }
      const cropId = raw.action === 'plant' ? assertCropId(raw.cropId) : undefined;
      return { plotId, action: raw.action, cropId } as const;
    });
    return plotBatchRepo.runBatch(id, actions);
  });

  app.patch('/api/profiles/:id/auto-farm', async (req) => {
    const { id } = req.params as { id: string };
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const settings: UpdateAutoFarmRequest = {};
    if (raw.autoHarvest !== undefined) {
      if (typeof raw.autoHarvest !== 'boolean') {
        throw new DomainError(400, 'INVALID_INPUT', 'autoHarvest must be a boolean');
      }
      settings.autoHarvest = raw.autoHarvest;
    }
    if (raw.autoPlantMode !== undefined) {
      if (raw.autoPlantMode !== 'none' && raw.autoPlantMode !== 'same' && raw.autoPlantMode !== 'selected') {
        throw new DomainError(400, 'INVALID_AUTO_PLANT_MODE', 'Invalid autoPlantMode');
      }
      settings.autoPlantMode = raw.autoPlantMode;
    }
    if (raw.autoPlantCropId !== undefined) {
      settings.autoPlantCropId = raw.autoPlantCropId === null ? null : assertCropId(raw.autoPlantCropId, 'autoPlantCropId');
    }
    return { profile: repo.updateAutoFarmSettings(id, settings) };
  });

  app.post('/api/profiles/:id/auto-farm/run', async (req) => {
    const { id } = req.params as { id: string };
    return repo.runAutoFarm(id);
  });

  app.post('/api/profiles/:id/inventory/sell', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      cropId?: unknown;
      itemKey?: unknown;
      quantity?: unknown;
      currency?: unknown;
    };
    const quantity = assertPositiveInt(body.quantity, 'quantity', 100_000);
    if (body.currency !== 'bucks' && body.currency !== 'gold') {
      throw new DomainError(400, 'INVALID_CURRENCY', 'currency must be bucks or gold');
    }
    if (body.itemKey !== undefined) {
      const itemKey = assertNonEmptyString(body.itemKey, 'itemKey', 64);
      return { profile: repo.sellItem(id, itemKey, quantity, body.currency) };
    }
    const cropId = assertCropId(body.cropId);
    return {
      profile: repo.sellCrop(id, cropId, quantity, body.currency),
    };
  });

  app.post('/api/profiles/:id/inventory/convert-seeds', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { cropId?: unknown; batches?: unknown };
    const cropId = assertCropId(body.cropId);
    const batches = body.batches === undefined ? 1 : assertPositiveInt(body.batches, 'batches', 10_000);
    const result = repo.convertCropToSeeds(id, cropId, batches);
    return {
      profile: result.snapshot,
      cropsConsumed: result.cropsConsumed,
      seedsProduced: result.seedsProduced,
    };
  });

  app.post('/api/profiles/:id/forest/:treeId/chop', async (req) => {
    const { id, treeId } = req.params as { id: string; treeId: string };
    const result = repo.chopTree(id, treeId);
    return { profile: result.snapshot, woodGained: result.woodGained };
  });

  app.post('/api/profiles/:id/shed/upgrade', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: repo.upgradeShed(id) };
  });

  app.post('/api/profiles/:id/barn/repair', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: repo.repairBarn(id) };
  });

  app.post('/api/profiles/:id/zones/unlock', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { zoneId?: unknown };
    const zoneId = assertZoneId(body.zoneId);
    return { profile: repo.unlockZone(id, zoneId) };
  });

  app.post('/api/profiles/:id/plots/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { gridX?: unknown; gridZ?: unknown };
    let gridX: number | undefined;
    let gridZ: number | undefined;
    if (body.gridX !== undefined || body.gridZ !== undefined) {
      gridX = assertGridCoord(body.gridX, 'gridX');
      gridZ = assertGridCoord(body.gridZ, 'gridZ');
    }
    const result = repo.buyPlot(id, gridX, gridZ);
    return {
      profile: result.snapshot,
      newPlotId: result.newPlotId,
      costBucks: result.costBucks,
    };
  });

  app.post('/api/profiles/:id/sprinklers/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      gridX?: unknown;
      gridZ?: unknown;
      initialWater?: unknown;
    };
    let gridX: number | undefined;
    let gridZ: number | undefined;
    if (body.gridX !== undefined || body.gridZ !== undefined) {
      gridX = assertGridCoord(body.gridX, 'gridX');
      gridZ = assertGridCoord(body.gridZ, 'gridZ');
    }
    const initialWater =
      body.initialWater === undefined
        ? 0
        : assertNonNegativeFinite(body.initialWater, 'initialWater', 10_000);
    const result = repo.buySprinkler(id, gridX, gridZ, initialWater);
    return {
      profile: result.snapshot,
      newSprinklerId: result.newSprinklerId,
      costBucks: result.costBucks,
    };
  });

  app.post('/api/profiles/:id/sprinklers/:sprinklerId/fill', async (req) => {
    const { id, sprinklerId } = req.params as { id: string; sprinklerId: string };
    const body = (req.body ?? {}) as { amount?: unknown };
    const amount = assertPositiveFinite(body.amount, 'amount', 10_000);
    return { profile: repo.fillSprinkler(id, sprinklerId, amount) };
  });

  app.post('/api/profiles/:id/layout', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { placements?: unknown };
    if (!Array.isArray(body.placements) || body.placements.length === 0 || body.placements.length > 500) {
      throw new DomainError(400, 'INVALID_LAYOUT', 'placements must be a non-empty array');
    }
    const placements = body.placements.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new DomainError(400, 'INVALID_LAYOUT', 'Invalid placement entry');
      }
      const p = item as Record<string, unknown>;
      return {
        id: assertNonEmptyString(p.id, 'placement.id', 64),
        gridX: assertGridCoord(p.gridX, 'placement.gridX'),
        gridZ: assertGridCoord(p.gridZ, 'placement.gridZ'),
        rotation: assertGridRotation(p.rotation),
      };
    });
    return { profile: repo.saveLayout(id, placements) };
  });

  app.post('/api/profiles/:id/minigames/start', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { gameId?: unknown };
    if (typeof body.gameId !== 'string') {
      throw new DomainError(400, 'INVALID_MINIGAME', 'gameId is required');
    }
    return minigameRepo.startRound(id, body.gameId);
  });

  app.post('/api/profiles/:id/minigames/well/complete', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { roundId?: unknown; score?: unknown };
    const roundId = assertNonEmptyString(body.roundId, 'roundId', 128);
    let score: number | undefined;
    if (body.score !== undefined) {
      score = assertNonNegativeFinite(body.score, 'score', 100_000);
    }
    return minigameRepo.completeRound(id, roundId, score);
  });

  app.post('/api/profiles/:id/ads/start', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { purpose?: unknown; roundId?: unknown };
    const purpose = assertNonEmptyString(body.purpose, 'purpose', 32);
    if (purpose !== 'minigame_2x' && purpose !== 'rainstorm_boost' && purpose !== 'wheel_spin') {
      throw new DomainError(400, 'INVALID_AD_PURPOSE', `Unknown ad purpose: ${purpose}`);
    }
    const roundId =
      body.roundId === undefined ? undefined : assertNonEmptyString(body.roundId, 'roundId', 128);
    return adProvider.issueVideoToken(id, purpose as AdPurpose, roundId);
  });

  app.post('/api/profiles/:id/ads/claim-2x', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { roundId?: unknown; adToken?: unknown };
    const roundId = assertNonEmptyString(body.roundId, 'roundId', 128);
    const adToken = assertNonEmptyString(body.adToken, 'adToken', 128);
    return minigameRepo.claim2xVideoBonus(id, roundId, adToken, adProvider);
  });

  app.post('/api/profiles/:id/rainstorm/activate', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { adToken?: unknown };
    const adToken = assertNonEmptyString(body.adToken, 'adToken', 128);
    return rainstormRepo.activateBoost(id, adToken, adProvider);
  });

  app.post('/api/profiles/:id/decor/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { decorKind?: unknown; gridX?: unknown; gridZ?: unknown };
    const decorKind = assertNonEmptyString(body.decorKind, 'decorKind', 64) as DecorKind;
    const gridX = body.gridX === undefined ? undefined : assertGridCoord(body.gridX, 'gridX');
    const gridZ = body.gridZ === undefined ? undefined : assertGridCoord(body.gridZ, 'gridZ');
    return livingValleyRepo.buyDecor(id, decorKind, gridX, gridZ);
  });

  app.post('/api/profiles/:id/visitors/:visitorId/fulfill', async (req) => {
    const { id, visitorId } = req.params as { id: string; visitorId: string };
    return livingValleyRepo.fulfillVisitor(id, visitorId);
  });

  app.post('/api/profiles/:id/visitors/:visitorId/dismiss', async (req) => {
    const { id, visitorId } = req.params as { id: string; visitorId: string };
    livingValleyRepo.dismissVisitor(id, visitorId);
    return { profile: repo.getProfileSnapshot(id) };
  });

  app.post('/api/profiles/:id/stand/list', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      slotIndex?: unknown;
      itemKey?: unknown;
      quantity?: unknown;
      pricePerUnitBucks?: unknown;
    };
    if (typeof body.slotIndex !== 'number' || !Number.isInteger(body.slotIndex)) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', 'slotIndex must be an integer');
    }
    const itemKey = assertNonEmptyString(body.itemKey, 'itemKey', 64);
    const quantity = assertPositiveInt(body.quantity, 'quantity', 99);
    const price = assertPositiveInt(body.pricePerUnitBucks, 'pricePerUnitBucks', 100_000);
    return {
      profile: livingValleyRepo.listStandItem(id, body.slotIndex, itemKey, quantity, price),
    };
  });

  app.post('/api/profiles/:id/stand/:slotIndex/collect', async (req) => {
    const { id, slotIndex } = req.params as { id: string; slotIndex: string };
    const parsedSlot = Number(slotIndex);
    if (!Number.isInteger(parsedSlot)) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', 'slotIndex must be an integer');
    }
    return livingValleyRepo.collectStandSlot(id, parsedSlot);
  });

  app.post('/api/profiles/:id/stand/:slotIndex/cancel', async (req) => {
    const { id, slotIndex } = req.params as { id: string; slotIndex: string };
    const parsedSlot = Number(slotIndex);
    if (!Number.isInteger(parsedSlot)) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', 'slotIndex must be an integer');
    }
    return { profile: livingValleyRepo.cancelStandSlot(id, parsedSlot) };
  });

  app.post('/api/profiles/:id/events/:eventId/claim', async (req) => {
    const { id, eventId } = req.params as { id: string; eventId: string };
    return livingValleyRepo.claimWorldEvent(id, eventId);
  });

  app.post('/api/profiles/:id/events/:eventId/merchant/buy', async (req) => {
    const { id, eventId } = req.params as { id: string; eventId: string };
    const body = (req.body ?? {}) as { offerId?: unknown };
    const offerId = assertNonEmptyString(body.offerId, 'offerId', 64);
    return livingValleyRepo.buyMerchantOffer(id, eventId, offerId);
  });

  app.post('/api/profiles/:id/offline-summary/ack', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: repo.acknowledgeOfflineSummary(id) };
  });

  app.post('/api/profiles/:id/wheel/spin', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { mode?: unknown; adToken?: unknown };
    const mode = assertNonEmptyString(body.mode, 'mode', 16);
    if (mode !== 'free' && mode !== 'ad') {
      throw new DomainError(400, 'INVALID_WHEEL_MODE', `Unknown spin mode: ${mode}`);
    }
    const adToken =
      body.adToken === undefined ? undefined : assertNonEmptyString(body.adToken, 'adToken', 128);
    return retentionRepo.spinWheel(id, mode as HarvestWheelSpinMode, adToken, adProvider);
  });

  app.post('/api/profiles/:id/crates/open', async (req) => {
    const { id } = req.params as { id: string };
    return retentionRepo.openMysteryCrate(id);
  });

  app.post('/api/profiles/:id/cosmetics/equip', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      hatId?: unknown;
      shirtId?: unknown;
      farmSignText?: unknown;
    };
    const hatId =
      body.hatId === undefined ? undefined : assertNonEmptyString(body.hatId, 'hatId', 64);
    const shirtId =
      body.shirtId === undefined ? undefined : assertNonEmptyString(body.shirtId, 'shirtId', 64);
    let farmSignText: string | undefined;
    if (body.farmSignText !== undefined) {
      if (typeof body.farmSignText !== 'string') {
        throw new DomainError(400, 'INVALID_FARM_SIGN', 'farmSignText must be a string');
      }
      farmSignText = body.farmSignText;
    }
    if (hatId === undefined && shirtId === undefined && farmSignText === undefined) {
      throw new DomainError(400, 'EMPTY_COSMETICS_UPDATE', 'Provide hatId, shirtId, or farmSignText');
    }
    return retentionRepo.updateCosmetics(id, { hatId, shirtId, farmSignText });
  });

  app.post('/api/profiles/:id/fishing/cast', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { timingScore?: unknown };
    let timingScore = 50;
    if (body.timingScore !== undefined) {
      if (
        typeof body.timingScore !== 'number' ||
        !Number.isFinite(body.timingScore) ||
        body.timingScore < 0 ||
        body.timingScore > 100
      ) {
        throw new DomainError(400, 'INVALID_TIMING_SCORE', 'timingScore must be between 0 and 100');
      }
      timingScore = body.timingScore;
    }
    return stretchRepo.castFishingLine(id, timingScore);
  });

  app.post('/api/profiles/:id/seasonal/claim', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { tierIndex?: unknown };
    if (
      typeof body.tierIndex !== 'number' ||
      !Number.isInteger(body.tierIndex) ||
      body.tierIndex < 0 ||
      body.tierIndex > 2
    ) {
      throw new DomainError(400, 'INVALID_SEASONAL_TIER', 'tierIndex must be 0, 1, or 2');
    }
    return stretchRepo.claimSeasonalTier(id, body.tierIndex);
  });

  app.post('/api/profiles/:id/account/bind', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email = assertNonEmptyString(body.email, 'email', 128);
    const password = assertNonEmptyString(body.password, 'password', 128);
    return authRepo.bindAccount(id, email, password);
  });

  app.post('/api/auth/login', async (req) => {
    const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email = assertNonEmptyString(body.email, 'email', 128);
    const password = assertNonEmptyString(body.password, 'password', 128);
    return authRepo.verifyLogin(email, password);
  });

  app.post('/api/profiles/:id/gold/convert-to-bucks', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { amountGold?: unknown; source?: unknown };
    const amountGold = assertPositiveFinite(body.amountGold, 'amountGold', 1_000_000);
    const source =
      body.source === undefined ? 'available' : assertNonEmptyString(body.source, 'source', 16);
    if (source !== 'available' && source !== 'pending') {
      throw new DomainError(400, 'INVALID_CONVERT_SOURCE', 'source must be available or pending');
    }
    return monetizationRepo.convertGoldToBucks(id, amountGold, source);
  });

  app.post('/api/profiles/:id/withdrawals', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      method?: unknown;
      destination?: unknown;
      amountGold?: unknown;
      idempotencyKey?: unknown;
    };
    const method = assertNonEmptyString(body.method, 'method', 32);
    if (!isValidPayoutMethod(method)) {
      throw new DomainError(400, 'INVALID_PAYOUT_METHOD', `Unsupported payout method: ${method}`);
    }
    const destination = assertNonEmptyString(body.destination, 'destination', 160);
    const amountGold = assertPositiveFinite(body.amountGold, 'amountGold', 1_000_000);
    const idempotencyKey =
      body.idempotencyKey === undefined
        ? undefined
        : assertNonEmptyString(body.idempotencyKey, 'idempotencyKey', 128);
    return monetizationRepo.requestWithdrawal(
      id,
      method as PayoutMethod,
      destination,
      amountGold,
      idempotencyKey,
    );
  });

  app.post('/api/profiles/:id/rain-barrel/collect', async (req) => {
    const { id } = req.params as { id: string };
    return rainBarrelRepo.collect(id);
  });

  app.post('/api/profiles/:id/rain-barrel/upgrade', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: rainBarrelRepo.upgrade(id) };
  });

  app.post('/api/profiles/:id/quests/:questId/claim', async (req) => {
    const { id, questId } = req.params as { id: string; questId: string };
    const cleanQuestId = assertNonEmptyString(questId, 'questId', 64);
    const body = (req.body ?? {}) as { periodKey?: unknown };
    const periodKey =
      body.periodKey === undefined ? undefined : assertNonEmptyString(body.periodKey, 'periodKey', 32);
    return questRepo.claimQuest(id, cleanQuestId, periodKey);
  });

  app.post('/api/profiles/:id/tutorial/skip', async (req) => {
    const { id } = req.params as { id: string };
    return { profile: questRepo.skipTutorial(id) };
  });

  app.post('/api/profiles/:id/daily-streak/claim', async (req) => {
    const { id } = req.params as { id: string };
    return questRepo.claimDailyStreak(id);
  });

  app.post('/api/profiles/:id/buildings/:kind/build', async (req) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!(kind in BUILDING_DEFS)) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }
    return { profile: productionRepo.buildBuilding(id, kind as BuildingKind) };
  });

  app.post('/api/profiles/:id/buildings/:kind/upgrade-slots', async (req) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!(kind in BUILDING_DEFS)) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }
    return { profile: productionRepo.upgradeQueueSlots(id, kind as BuildingKind) };
  });

  app.post('/api/profiles/:id/buildings/:kind/jobs', async (req) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!(kind in BUILDING_DEFS)) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }
    const body = (req.body ?? {}) as { recipeId?: unknown };
    const recipeId = assertNonEmptyString(body.recipeId, 'recipeId', 64);
    return productionRepo.startJob(id, kind as BuildingKind, recipeId);
  });

  app.post('/api/profiles/:id/jobs/:jobId/collect', async (req) => {
    const { id, jobId } = req.params as { id: string; jobId: string };
    const cleanJobId = assertNonEmptyString(jobId, 'jobId', 128);
    return productionRepo.collectJob(id, cleanJobId);
  });

  app.post('/api/profiles/:id/animals/:penKind/build', async (req) => {
    const { id, penKind } = req.params as { id: string; penKind: string };
    if (!(penKind in ANIMAL_PEN_DEFS)) {
      throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${penKind}`);
    }
    return { profile: animalRepo.buildPen(id, penKind as AnimalPenKind) };
  });

  app.post('/api/profiles/:id/animals/:penKind/buy-animal', async (req) => {
    const { id, penKind } = req.params as { id: string; penKind: string };
    if (!(penKind in ANIMAL_PEN_DEFS)) {
      throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${penKind}`);
    }
    return { profile: animalRepo.buyAnimal(id, penKind as AnimalPenKind) };
  });

  app.post('/api/profiles/:id/animals/:penKind/feed', async (req) => {
    const { id, penKind } = req.params as { id: string; penKind: string };
    if (!(penKind in ANIMAL_PEN_DEFS)) {
      throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${penKind}`);
    }
    return { profile: animalRepo.feedPen(id, penKind as AnimalPenKind) };
  });

  app.post('/api/profiles/:id/animals/:penKind/collect', async (req) => {
    const { id, penKind } = req.params as { id: string; penKind: string };
    if (!(penKind in ANIMAL_PEN_DEFS)) {
      throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${penKind}`);
    }
    return animalRepo.collectPen(id, penKind as AnimalPenKind);
  });

  app.post('/api/profiles/:id/animals/:penKind/revive', async (req) => {
    const { id, penKind } = req.params as { id: string; penKind: string };
    if (!(penKind in ANIMAL_PEN_DEFS)) {
      throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${penKind}`);
    }
    return { profile: animalRepo.revivePen(id, penKind as AnimalPenKind) };
  });

  app.post('/api/profiles/:id/quarry/mine', async (req) => {
    const { id } = req.params as { id: string };
    return workshopRepo.mineQuarry(id);
  });

  app.post('/api/profiles/:id/forge/upgrade-tool', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { toolKind?: unknown };
    const toolKind = assertNonEmptyString(body.toolKind, 'toolKind', 16);
    if (toolKind !== 'hoe' && toolKind !== 'can' && toolKind !== 'axe') {
      throw new DomainError(400, 'INVALID_TOOL', `Unknown tool: ${toolKind}`);
    }
    return workshopRepo.upgradeTool(id, toolKind as ToolKind);
  });

  app.post('/api/profiles/:id/orchard/plant', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { treeKind?: unknown };
    const treeKind = assertNonEmptyString(body.treeKind, 'treeKind', 16);
    if (!(treeKind in ORCHARD_TREE_DEFS)) {
      throw new DomainError(400, 'INVALID_TREE_KIND', `Unknown orchard tree: ${treeKind}`);
    }
    return orchardRepo.plantTree(id, treeKind as OrchardTreeKind);
  });

  app.post('/api/profiles/:id/orchard/:treeId/water', async (req) => {
    const { id, treeId } = req.params as { id: string; treeId: string };
    const cleanTreeId = assertNonEmptyString(treeId, 'treeId', 128);
    return orchardRepo.waterTree(id, cleanTreeId);
  });

  app.post('/api/profiles/:id/orchard/:treeId/harvest', async (req) => {
    const { id, treeId } = req.params as { id: string; treeId: string };
    const cleanTreeId = assertNonEmptyString(treeId, 'treeId', 128);
    return orchardRepo.harvestTree(id, cleanTreeId);
  });

  app.post('/api/profiles/:id/orders/:orderId/deliver', async (req) => {
    const { id, orderId } = req.params as { id: string; orderId: string };
    const body = (req.body ?? {}) as { itemKey?: unknown };
    const itemKey =
      body.itemKey === undefined ? undefined : assertNonEmptyString(body.itemKey, 'itemKey', 64);
    return repo.deliverTruckOrder(id, orderId, itemKey);
  });

  app.post('/api/profiles/:id/orders/:orderId/reroll', async (req) => {
    const { id, orderId } = req.params as { id: string; orderId: string };
    return { profile: repo.rerollTruckOrder(id, orderId) };
  });

  app.post('/api/profiles/:id/boat/crates/:crateIndex/load', async (req) => {
    const { id, crateIndex } = req.params as { id: string; crateIndex: string };
    if (!/^\d+$/.test(crateIndex)) {
      throw new DomainError(400, 'INVALID_CRATE_INDEX', 'Crate index must be a non-negative integer');
    }
    const idx = Number(crateIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 20) {
      throw new DomainError(400, 'INVALID_CRATE_INDEX', 'Crate index out of range');
    }
    return repo.loadBoatCrate(id, idx);
  });

  app.post('/api/webhooks/offerwall/:provider', async (req) => {
    const { provider } = req.params as { provider: string };
    if (!isValidOfferwallProvider(provider)) {
      throw new DomainError(400, 'INVALID_PROVIDER', `Unknown offerwall provider: ${provider}`);
    }
    const body = (req.body ?? {}) as {
      profileId?: unknown;
      transactionId?: unknown;
      revenueUsd?: unknown;
      offerTitle?: unknown;
      timestampMs?: unknown;
      signature?: unknown;
    };
    const profileId = assertNonEmptyString(body.profileId, 'profileId', 128);
    const transactionId = assertNonEmptyString(body.transactionId, 'transactionId', 128);
    const revenueUsd = assertPositiveFinite(body.revenueUsd, 'revenueUsd', 500);
    const timestampMs = assertPositiveInt(body.timestampMs, 'timestampMs', Number.MAX_SAFE_INTEGER);
    const signature = assertNonEmptyString(body.signature, 'signature', 128);
    const offerTitle =
      body.offerTitle === undefined ? undefined : assertNonEmptyString(body.offerTitle, 'offerTitle', 80);

    return monetizationRepo.processOfferwallPostback({
      provider,
      profileId,
      transactionId,
      revenueUsd,
      offerTitle,
      timestampMs,
      signature,
    });
  });

  // Strict Dev Tools Guardrail: /api/dev/* completely absent unless devToolsEnabled === true
  if (options.devToolsEnabled) {
    app.patch('/api/dev/profiles/:id', async (req) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as DevPatchProfileRequest;
      return { profile: repo.devPatchProfile(id, body) };
    });

    app.post('/api/dev/profiles/:id/offerwall/simulate', async (req) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as {
        provider?: unknown;
        revenueUsd?: unknown;
        offerTitle?: unknown;
      };
      const provider = assertNonEmptyString(body.provider, 'provider', 32);
      if (!isValidOfferwallProvider(provider)) {
        throw new DomainError(400, 'INVALID_PROVIDER', `Unknown offerwall provider: ${provider}`);
      }
      const revenueUsd = assertPositiveFinite(body.revenueUsd, 'revenueUsd', 500);
      const offerTitle =
        body.offerTitle === undefined ? undefined : assertNonEmptyString(body.offerTitle, 'offerTitle', 80);
      return monetizationRepo.simulateDevOfferwallPostback(
        id,
        provider as OfferwallProviderId,
        revenueUsd,
        offerTitle,
      );
    });

    app.get('/api/dev/withdrawals', async (req) => {
      const q = (req.query ?? {}) as { status?: unknown };
      const status =
        typeof q.status === 'string' && q.status.trim().length > 0
          ? (q.status.trim() as WithdrawalStatus)
          : undefined;
      return monetizationRepo.listWithdrawalsForAdmin(status);
    });

    app.post('/api/dev/withdrawals/:withdrawalId/review', async (req) => {
      const { withdrawalId } = req.params as { withdrawalId: string };
      const body = (req.body ?? {}) as { decision?: unknown; note?: unknown };
      const decision = assertNonEmptyString(body.decision, 'decision', 16);
      if (decision !== 'approve' && decision !== 'reject') {
        throw new DomainError(400, 'INVALID_DECISION', 'decision must be approve or reject');
      }
      const note =
        body.note === undefined ? undefined : assertNonEmptyString(body.note, 'note', 160);
      return monetizationRepo.reviewWithdrawal(withdrawalId, decision, note);
    });
  }

  return app;
}
