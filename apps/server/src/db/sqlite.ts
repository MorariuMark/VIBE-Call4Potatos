import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DatabaseSync: NodeDatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

/**
 * Opens the local SQLite database with WAL concurrency and foreign-key enforcement.
 */
export function openSqliteDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    dbPath = resolved;
  }

  const db = new NodeDatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  migrateSqliteSchema(db);
  return db;
}

export function migrateSqliteSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      water REAL NOT NULL DEFAULT 6.0,
      backed_water_balance REAL NOT NULL DEFAULT 6.0,
      backed_water_spent REAL NOT NULL DEFAULT 0,
      farm_bucks INTEGER NOT NULL DEFAULT 20,
      harvest_gold REAL NOT NULL DEFAULT 0,
      gold_minted_total REAL NOT NULL DEFAULT 0,
      pending_gold REAL NOT NULL DEFAULT 0,
      wood INTEGER NOT NULL DEFAULT 0,
      shed_tier INTEGER NOT NULL DEFAULT 1,
      barn_repaired INTEGER NOT NULL DEFAULT 0,
      rain_barrel_tier INTEGER NOT NULL DEFAULT 1,
      rain_barrel_collected_at_ms INTEGER NOT NULL DEFAULT 0,
      tutorial_skipped INTEGER NOT NULL DEFAULT 0,
      geo_tier TEXT NOT NULL DEFAULT 'tier1',
      hoe_tier INTEGER NOT NULL DEFAULT 1,
      can_tier INTEGER NOT NULL DEFAULT 1,
      axe_tier INTEGER NOT NULL DEFAULT 1,
      quarry_last_mined_at_ms INTEGER,
      order_streak INTEGER NOT NULL DEFAULT 0,
      auto_harvest INTEGER NOT NULL DEFAULT 0,
      auto_plant_mode TEXT NOT NULL DEFAULT 'none',
      auto_plant_crop_id TEXT,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS unlocked_zones (
      profile_id TEXT NOT NULL,
      zone_id TEXT NOT NULL,
      unlocked_at_ms INTEGER NOT NULL,
      PRIMARY KEY (profile_id, zone_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS placements (
      profile_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      grid_x INTEGER NOT NULL,
      grid_z INTEGER NOT NULL,
      footprint_w INTEGER NOT NULL,
      footprint_d INTEGER NOT NULL,
      rotation INTEGER NOT NULL DEFAULT 0,
      zone_id TEXT,
      movable INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (profile_id, id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plot_crops (
      profile_id TEXT NOT NULL,
      plot_id TEXT NOT NULL,
      crop_id TEXT,
      planted_at_ms INTEGER,
      watered_at_ms INTEGER,
      water_spent REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, plot_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sprinklers (
      profile_id TEXT NOT NULL,
      sprinkler_id TEXT NOT NULL,
      water_stored REAL NOT NULL DEFAULT 0,
      backed_water_stored REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, sprinkler_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      profile_id TEXT NOT NULL,
      item_key TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, item_key),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS forest_trees (
      profile_id TEXT NOT NULL,
      tree_id TEXT NOT NULL,
      grid_x INTEGER NOT NULL,
      grid_z INTEGER NOT NULL,
      scale REAL NOT NULL DEFAULT 1.0,
      chopped_at_ms INTEGER,
      PRIMARY KEY (profile_id, tree_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ledger_events (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      water_delta REAL NOT NULL DEFAULT 0,
      bucks_delta INTEGER NOT NULL DEFAULT 0,
      gold_delta REAL NOT NULL DEFAULT 0,
      wood_delta INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS truck_orders (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      slot_index INTEGER NOT NULL,
      buyer_name TEXT NOT NULL,
      is_premium INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL,
      embedded_water REAL NOT NULL DEFAULT 0,
      reward_bucks INTEGER NOT NULL DEFAULT 0,
      reward_gold REAL NOT NULL DEFAULT 0,
      reward_xp INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS boat_contracts (
      profile_id TEXT PRIMARY KEY,
      id TEXT NOT NULL,
      week_number INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'docked',
      crates_json TEXT NOT NULL,
      embedded_water REAL NOT NULL DEFAULT 0,
      completion_bonus_bucks INTEGER NOT NULL DEFAULT 0,
      completion_bonus_gold REAL NOT NULL DEFAULT 0,
      completion_bonus_xp INTEGER NOT NULL DEFAULT 0,
      expires_at_ms INTEGER NOT NULL,
      next_arrival_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS minigame_rounds (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      game_id TEXT NOT NULL,
      started_at_ms INTEGER NOT NULL,
      completed_at_ms INTEGER,
      score INTEGER,
      water_gained REAL NOT NULL DEFAULT 0,
      bucks_gained INTEGER NOT NULL DEFAULT 0,
      double_claimed INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ad_video_tokens (
      token TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      purpose TEXT NOT NULL,
      round_id TEXT,
      signature TEXT NOT NULL,
      issued_at_ms INTEGER NOT NULL,
      min_watch_seconds INTEGER NOT NULL DEFAULT 5,
      consumed_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_minigame_rounds_profile_completed
      ON minigame_rounds(profile_id, completed_at_ms);

    CREATE TABLE IF NOT EXISTS rainstorm_boosts (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      multiplier REAL NOT NULL DEFAULT 20,
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_rainstorm_boosts_profile
      ON rainstorm_boosts(profile_id, start_ms);

    CREATE TABLE IF NOT EXISTS villager_visitors (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      villager_id TEXT NOT NULL,
      item_key TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      reward_bucks INTEGER NOT NULL,
      reward_xp INTEGER NOT NULL,
      arrived_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_villager_visitors_profile
      ON villager_visitors(profile_id, status, expires_at_ms);

    CREATE TABLE IF NOT EXISTS roadside_listings (
      profile_id TEXT NOT NULL,
      slot_index INTEGER NOT NULL,
      item_key TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      price_per_unit_bucks INTEGER NOT NULL,
      listed_at_ms INTEGER NOT NULL,
      sells_at_ms INTEGER NOT NULL,
      PRIMARY KEY (profile_id, slot_index),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS world_events (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      payload_json TEXT NOT NULL DEFAULT '{}',
      starts_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      resolved_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_world_events_profile
      ON world_events(profile_id, status, expires_at_ms);

    CREATE TABLE IF NOT EXISTS wheel_spins (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      spin_mode TEXT NOT NULL,
      segment_id TEXT NOT NULL,
      reward_json TEXT NOT NULL DEFAULT '{}',
      spun_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_wheel_spins_profile_mode
      ON wheel_spins(profile_id, spin_mode, spun_at_ms);

    CREATE TABLE IF NOT EXISTS crate_openings (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      drop_id TEXT NOT NULL,
      rarity TEXT NOT NULL,
      cost_bucks INTEGER NOT NULL,
      reward_json TEXT NOT NULL DEFAULT '{}',
      opened_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_crate_openings_profile
      ON crate_openings(profile_id, opened_at_ms);

    CREATE TABLE IF NOT EXISTS offerwall_postbacks (
      transaction_id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      offer_title TEXT NOT NULL DEFAULT '',
      revenue_usd REAL NOT NULL,
      water_credited REAL NOT NULL,
      bucks_bonus INTEGER NOT NULL DEFAULT 0,
      is_pending_eligible INTEGER NOT NULL DEFAULT 0,
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_offerwall_postbacks_profile
      ON offerwall_postbacks(profile_id, created_at_ms);

    CREATE TABLE IF NOT EXISTS pending_gold_lots (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      amount_gold REAL NOT NULL,
      source_transaction_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at_ms INTEGER NOT NULL,
      clears_at_ms INTEGER NOT NULL,
      cleared_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pending_gold_lots_profile
      ON pending_gold_lots(profile_id, status, clears_at_ms);

    CREATE TABLE IF NOT EXISTS revenue_events (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      source TEXT NOT NULL,
      provider TEXT NOT NULL,
      revenue_usd REAL NOT NULL,
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_revenue_events_time
      ON revenue_events(created_at_ms);

    CREATE INDEX IF NOT EXISTS idx_revenue_events_profile
      ON revenue_events(profile_id, created_at_ms);

    CREATE TABLE IF NOT EXISTS profile_accounts (
      profile_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      bound_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      method TEXT NOT NULL,
      destination TEXT NOT NULL,
      amount_gold REAL NOT NULL,
      amount_usd REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      review_note TEXT,
      created_at_ms INTEGER NOT NULL,
      reviewed_at_ms INTEGER,
      idempotency_key TEXT UNIQUE,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_withdrawals_profile
      ON withdrawals(profile_id, created_at_ms);

    CREATE INDEX IF NOT EXISTS idx_withdrawals_status
      ON withdrawals(status, created_at_ms);

    CREATE TABLE IF NOT EXISTS fishing_catches (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      catch_id TEXT NOT NULL,
      timing_score INTEGER NOT NULL,
      reward_bucks INTEGER NOT NULL,
      reward_xp INTEGER NOT NULL,
      reward_wood INTEGER NOT NULL,
      caught_at_ms INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_fishing_catches_profile
      ON fishing_catches(profile_id, caught_at_ms);

    CREATE TABLE IF NOT EXISTS seasonal_event_progress (
      profile_id TEXT NOT NULL,
      week_key TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      claimed_tiers_json TEXT NOT NULL DEFAULT '[]',
      updated_at_ms INTEGER NOT NULL,
      PRIMARY KEY (profile_id, week_key),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quest_progress (
      profile_id TEXT NOT NULL,
      quest_id TEXT NOT NULL,
      period_key TEXT NOT NULL DEFAULT 'lifetime',
      progress INTEGER NOT NULL DEFAULT 0,
      completed_at_ms INTEGER,
      claimed_at_ms INTEGER,
      PRIMARY KEY (profile_id, quest_id, period_key),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS profile_stats (
      profile_id TEXT PRIMARY KEY,
      crops_planted INTEGER NOT NULL DEFAULT 0,
      plots_watered INTEGER NOT NULL DEFAULT 0,
      crops_harvested INTEGER NOT NULL DEFAULT 0,
      golden_harvests INTEGER NOT NULL DEFAULT 0,
      crops_sold INTEGER NOT NULL DEFAULT 0,
      seeds_bought INTEGER NOT NULL DEFAULT 0,
      trees_chopped INTEGER NOT NULL DEFAULT 0,
      rain_barrels_collected INTEGER NOT NULL DEFAULT 0,
      truck_orders_completed INTEGER NOT NULL DEFAULT 0,
      boat_crates_loaded INTEGER NOT NULL DEFAULT 0,
      boat_contracts_completed INTEGER NOT NULL DEFAULT 0,
      minigames_completed INTEGER NOT NULL DEFAULT 0,
      plots_bought INTEGER NOT NULL DEFAULT 0,
      zones_unlocked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_streaks (
      profile_id TEXT PRIMARY KEY,
      current_streak INTEGER NOT NULL DEFAULT 0,
      last_claim_utc_day TEXT,
      last_claim_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS unlocked_cosmetics (
      profile_id TEXT NOT NULL,
      cosmetic_id TEXT NOT NULL,
      unlocked_at_ms INTEGER NOT NULL,
      PRIMARY KEY (profile_id, cosmetic_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS production_buildings (
      profile_id TEXT NOT NULL,
      building_kind TEXT NOT NULL,
      queue_slots INTEGER NOT NULL DEFAULT 2,
      built_at_ms INTEGER NOT NULL,
      PRIMARY KEY (profile_id, building_kind),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS production_jobs (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      building_kind TEXT NOT NULL,
      recipe_id TEXT NOT NULL,
      started_at_ms INTEGER NOT NULL,
      completes_at_ms INTEGER NOT NULL,
      collected_at_ms INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_production_jobs_profile_active
      ON production_jobs(profile_id, collected_at_ms);

    CREATE TABLE IF NOT EXISTS animal_pens (
      profile_id TEXT NOT NULL,
      pen_kind TEXT NOT NULL,
      animal_count INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'idle',
      fed_at_ms INTEGER,
      ready_at_ms INTEGER,
      dormant_at_ms INTEGER,
      PRIMARY KEY (profile_id, pen_kind),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orchard_trees (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      slot_index INTEGER NOT NULL,
      tree_kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'dry',
      watered_at_ms INTEGER,
      ready_at_ms INTEGER,
      planted_at_ms INTEGER NOT NULL,
      UNIQUE (profile_id, slot_index),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
  `);

  const profileCols = new Set(
    (db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>).map(
      (c) => c.name,
    ),
  );
  if (!profileCols.has('auto_harvest')) {
    db.exec('ALTER TABLE profiles ADD COLUMN auto_harvest INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('auto_plant_mode')) {
    db.exec("ALTER TABLE profiles ADD COLUMN auto_plant_mode TEXT NOT NULL DEFAULT 'none';");
  }
  if (!profileCols.has('auto_plant_crop_id')) {
    db.exec('ALTER TABLE profiles ADD COLUMN auto_plant_crop_id TEXT;');
  }
  if (!profileCols.has('backed_water_balance')) {
    db.exec('ALTER TABLE profiles ADD COLUMN backed_water_balance REAL NOT NULL DEFAULT 6.0;');
  }
  if (!profileCols.has('backed_water_spent')) {
    db.exec('ALTER TABLE profiles ADD COLUMN backed_water_spent REAL NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('gold_minted_total')) {
    db.exec('ALTER TABLE profiles ADD COLUMN gold_minted_total REAL NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('rain_barrel_tier')) {
    db.exec('ALTER TABLE profiles ADD COLUMN rain_barrel_tier INTEGER NOT NULL DEFAULT 1;');
  }
  if (!profileCols.has('rain_barrel_collected_at_ms')) {
    db.exec('ALTER TABLE profiles ADD COLUMN rain_barrel_collected_at_ms INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('tutorial_skipped')) {
    db.exec('ALTER TABLE profiles ADD COLUMN tutorial_skipped INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('hoe_tier')) {
    db.exec('ALTER TABLE profiles ADD COLUMN hoe_tier INTEGER NOT NULL DEFAULT 1;');
  }
  if (!profileCols.has('can_tier')) {
    db.exec('ALTER TABLE profiles ADD COLUMN can_tier INTEGER NOT NULL DEFAULT 1;');
  }
  if (!profileCols.has('axe_tier')) {
    db.exec('ALTER TABLE profiles ADD COLUMN axe_tier INTEGER NOT NULL DEFAULT 1;');
  }
  if (!profileCols.has('quarry_last_mined_at_ms')) {
    db.exec('ALTER TABLE profiles ADD COLUMN quarry_last_mined_at_ms INTEGER;');
  }
  if (!profileCols.has('order_streak')) {
    db.exec('ALTER TABLE profiles ADD COLUMN order_streak INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('geo_tier')) {
    db.exec("ALTER TABLE profiles ADD COLUMN geo_tier TEXT NOT NULL DEFAULT 'tier1';");
  }
  if (!profileCols.has('last_seen_at_ms')) {
    db.exec('ALTER TABLE profiles ADD COLUMN last_seen_at_ms INTEGER;');
    db.exec('UPDATE profiles SET last_seen_at_ms = created_at_ms WHERE last_seen_at_ms IS NULL;');
  }
  if (!profileCols.has('crate_pity_counter')) {
    db.exec('ALTER TABLE profiles ADD COLUMN crate_pity_counter INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('equipped_hat_id')) {
    db.exec("ALTER TABLE profiles ADD COLUMN equipped_hat_id TEXT NOT NULL DEFAULT 'hat_straw';");
  }
  if (!profileCols.has('equipped_shirt_id')) {
    db.exec("ALTER TABLE profiles ADD COLUMN equipped_shirt_id TEXT NOT NULL DEFAULT 'shirt_blue';");
  }
  if (!profileCols.has('farm_sign_text')) {
    db.exec("ALTER TABLE profiles ADD COLUMN farm_sign_text TEXT NOT NULL DEFAULT 'Valley Homestead';");
  }
  if (!profileCols.has('pending_backed_water')) {
    db.exec('ALTER TABLE profiles ADD COLUMN pending_backed_water REAL NOT NULL DEFAULT 0;');
  }
  if (!profileCols.has('pending_gold_budget_water')) {
    db.exec('ALTER TABLE profiles ADD COLUMN pending_gold_budget_water REAL NOT NULL DEFAULT 0;');
  }

  const mgCols = new Set(
    (db.prepare('PRAGMA table_info(minigame_rounds)').all() as Array<{ name: string }>).map(
      (c) => c.name,
    ),
  );
  if (!mgCols.has('double_claimed')) {
    db.exec('ALTER TABLE minigame_rounds ADD COLUMN double_claimed INTEGER NOT NULL DEFAULT 0;');
  }

  const sprinklerCols = new Set(
    (db.prepare('PRAGMA table_info(sprinklers)').all() as Array<{ name: string }>).map(
      (c) => c.name,
    ),
  );
  if (!sprinklerCols.has('backed_water_stored')) {
    db.exec('ALTER TABLE sprinklers ADD COLUMN backed_water_stored REAL NOT NULL DEFAULT 0;');
  }
}

/**
 * Executes a write operation inside a SQLite BEGIN IMMEDIATE transaction
 * to serialize concurrent balance/inventory/ledger mutations cleanly.
 */
export function runImmediateTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors if transaction already aborted
    }
    throw err;
  }
}
