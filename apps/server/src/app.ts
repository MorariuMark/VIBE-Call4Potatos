import cors from '@fastify/cors';
import {
  TILE_SIZE,
  type CropId,
  type DevPatchProfileRequest,
  type SaveLayoutRequest,
  type UpdateAutoFarmRequest,
  type ZoneId,
} from '@valleyyield/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { openSqliteDatabase } from './db/sqlite.js';
import { DomainError, FarmRepository } from './repositories/FarmRepository.js';
import { MinigameRepository } from './repositories/MinigameRepository.js';

export interface ServerOptions {
  dbPath: string;
  devToolsEnabled: boolean;
  logger?: boolean;
}

export async function buildServer(options: ServerOptions): Promise<FastifyInstance> {
  const db = openSqliteDatabase(options.dbPath);
  const repo = new FarmRepository(db);
  const minigameRepo = new MinigameRepository(db, repo);

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, {
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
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
    const body = (req.body ?? {}) as { name?: string };
    return { profile: repo.createProfile(body.name ?? 'New Farm') };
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
    const body = (req.body ?? {}) as { cropId: CropId; quantity: number };
    return { profile: repo.buySeeds(id, body.cropId, Number(body.quantity ?? 1)) };
  });

  app.post('/api/profiles/:id/plots/:plotId/plant', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    const body = (req.body ?? {}) as { cropId: CropId };
    return { profile: repo.plantCrop(id, plotId, body.cropId) };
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
      harvested: { cropId: result.cropId, quantity: result.quantity, xpGained: result.xpGained },
    };
  });

  app.post('/api/profiles/:id/plots/:plotId/compost', async (req) => {
    const { id, plotId } = req.params as { id: string; plotId: string };
    return { profile: repo.compostPlot(id, plotId) };
  });

  app.patch('/api/profiles/:id/auto-farm', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as UpdateAutoFarmRequest;
    return { profile: repo.updateAutoFarmSettings(id, body) };
  });

  app.post('/api/profiles/:id/auto-farm/run', async (req) => {
    const { id } = req.params as { id: string };
    return repo.runAutoFarm(id);
  });

  app.post('/api/profiles/:id/inventory/sell', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      cropId: CropId;
      quantity: number;
      currency: 'bucks' | 'gold';
    };
    return {
      profile: repo.sellCrop(id, body.cropId, Number(body.quantity ?? 1), body.currency),
    };
  });

  app.post('/api/profiles/:id/inventory/convert-seeds', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { cropId: CropId; batches?: number };
    const result = repo.convertCropToSeeds(id, body.cropId, Number(body.batches ?? 1));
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
    const body = (req.body ?? {}) as { zoneId?: ZoneId };
    if (!body.zoneId) {
      return { error: { code: 'INVALID_BODY', message: 'zoneId is required' } };
    }
    return { profile: repo.unlockZone(id, body.zoneId) };
  });

  app.post('/api/profiles/:id/plots/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { gridX?: number; gridZ?: number };
    const result = repo.buyPlot(id, body.gridX, body.gridZ);
    return {
      profile: result.snapshot,
      newPlotId: result.newPlotId,
      costBucks: result.costBucks,
    };
  });

  app.post('/api/profiles/:id/sprinklers/buy', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      gridX?: number;
      gridZ?: number;
      initialWater?: number;
    };
    const result = repo.buySprinkler(
      id,
      body.gridX,
      body.gridZ,
      Number(body.initialWater ?? 0),
    );
    return {
      profile: result.snapshot,
      newSprinklerId: result.newSprinklerId,
      costBucks: result.costBucks,
    };
  });

  app.post('/api/profiles/:id/sprinklers/:sprinklerId/fill', async (req) => {
    const { id, sprinklerId } = req.params as { id: string; sprinklerId: string };
    const body = (req.body ?? {}) as { amount: number };
    return { profile: repo.fillSprinkler(id, sprinklerId, Number(body.amount ?? 0)) };
  });

  app.post('/api/profiles/:id/layout', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as SaveLayoutRequest;
    return { profile: repo.saveLayout(id, body.placements) };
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
    if (typeof body.roundId !== 'string' || body.roundId.trim().length === 0) {
      throw new DomainError(400, 'INVALID_ROUND_ID', 'roundId is required');
    }
    const score = body.score === undefined ? undefined : Number(body.score);
    return minigameRepo.completeRound(id, body.roundId, score);
  });

  app.post('/api/profiles/:id/orders/:orderId/deliver', async (req) => {
    const { id, orderId } = req.params as { id: string; orderId: string };
    const body = (req.body ?? {}) as { itemKey?: string };
    return repo.deliverTruckOrder(id, orderId, body.itemKey);
  });

  app.post('/api/profiles/:id/orders/:orderId/reroll', async (req) => {
    const { id, orderId } = req.params as { id: string; orderId: string };
    return { profile: repo.rerollTruckOrder(id, orderId) };
  });

  app.post('/api/profiles/:id/boat/crates/:crateIndex/load', async (req) => {
    const { id, crateIndex } = req.params as { id: string; crateIndex: string };
    const idx = Number(crateIndex);
    if (!Number.isInteger(idx) || idx < 0) {
      return { error: 'INVALID_CRATE_INDEX', message: 'Crate index must be a non-negative integer' };
    }
    return repo.loadBoatCrate(id, idx);
  });

  // Strict Dev Tools Guardrail: /api/dev/* completely absent unless devToolsEnabled === true
  if (options.devToolsEnabled) {
    app.patch('/api/dev/profiles/:id', async (req) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as DevPatchProfileRequest;
      return { profile: repo.devPatchProfile(id, body) };
    });
  }

  return app;
}
