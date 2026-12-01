import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';

export const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/livebox.db');

export interface AuditInput {
  userId?: string | null;
  action: string;
  module: string;
  tableName: string;
  recordId?: string | null;
  oldValues?: any;
  newValues?: any;
  reason?: string | null;
  result?: 'Succès' | 'Refusé' | 'Erreur';
  ipAddress?: string | null;
}

export function logAudit(input: AuditInput): void {
  try {
    const { v4: uuidv4 } = require('uuid');
    getDb().prepare(`
      INSERT INTO audit_log (id, user_id, action, module, table_name, record_id, old_values, new_values, reason, result, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      uuidv4(),
      input.userId || null,
      input.action,
      input.module,
      input.tableName,
      input.recordId || null,
      input.oldValues !== undefined ? (typeof input.oldValues === 'string' ? input.oldValues : JSON.stringify(input.oldValues)) : null,
      input.newValues !== undefined ? (typeof input.newValues === 'string' ? input.newValues : JSON.stringify(input.newValues)) : null,
      input.reason || null,
      input.result || 'Succès',
      input.ipAddress || null
    );
  } catch (e) {
    console.error('Audit log error:', e);
  }
}

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

export function initDatabase(): void {
  const db = getDb();

  db.exec(`
    -- Application configuration
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Users / roles (dynamically extensible roles)
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Workshop configuration
    CREATE TABLE IF NOT EXISTS workshops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Shifts
    CREATE TABLE IF NOT EXISTS shifts (
      id TEXT PRIMARY KEY,
      workshop_id TEXT REFERENCES workshops(id),
      name TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Stations (postes de travail)
    CREATE TABLE IF NOT EXISTS stations (
      id TEXT PRIMARY KEY,
      workshop_id TEXT REFERENCES workshops(id),
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      operation_type TEXT DEFAULT 'PRODUCTION',
      daily_target INTEGER,
      hourly_target INTEGER,
      takt_time_seconds REAL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Workers (opérateurs)
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      employee_id TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Worker-Station assignments
    CREATE TABLE IF NOT EXISTS worker_station_assignments (
      id TEXT PRIMARY KEY,
      worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Defect types (dynamically configured per operation or station)
    CREATE TABLE IF NOT EXISTS defect_types (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      operation_type TEXT NOT NULL DEFAULT 'ALL',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Production orders
    CREATE TABLE IF NOT EXISTS production_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      description TEXT,
      planned_quantity INTEGER,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Hourly production entries
    CREATE TABLE IF NOT EXISTS production_entries (
      id TEXT PRIMARY KEY,
      entry_date TEXT NOT NULL,
      shift_id TEXT NOT NULL REFERENCES shifts(id),
      hour_slot INTEGER NOT NULL CHECK(hour_slot BETWEEN 1 AND 24),
      station_id TEXT NOT NULL REFERENCES stations(id),
      worker_id TEXT NOT NULL REFERENCES workers(id),
      production_order_id TEXT REFERENCES production_orders(id),
      planned_quantity INTEGER,
      produced_quantity INTEGER NOT NULL DEFAULT 0,
      good_quantity INTEGER NOT NULL DEFAULT 0,
      rejected_quantity INTEGER NOT NULL DEFAULT 0,
      rework_quantity INTEGER NOT NULL DEFAULT 0,
      downtime_minutes INTEGER NOT NULL DEFAULT 0,
      remarks TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','needs_correction','validated','locked')),
      rejection_reason TEXT,
      validated_by TEXT REFERENCES users(id),
      validated_at TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      updated_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(entry_date, shift_id, hour_slot, station_id, worker_id)
    );

    -- Quality defect records (dynamically linked to any operation / station)
    CREATE TABLE IF NOT EXISTS quality_defects (
      id TEXT PRIMARY KEY,
      entry_date TEXT NOT NULL,
      shift_id TEXT REFERENCES shifts(id),
      hour_slot INTEGER CHECK(hour_slot BETWEEN 1 AND 24),
      station_id TEXT NOT NULL REFERENCES stations(id),
      worker_id TEXT REFERENCES workers(id),
      production_order_id TEXT REFERENCES production_orders(id),
      operation_type TEXT NOT NULL,
      defect_type_id TEXT NOT NULL REFERENCES defect_types(id),
      inspected_quantity INTEGER NOT NULL DEFAULT 0,
      conforming_quantity INTEGER NOT NULL DEFAULT 0,
      rejected_quantity INTEGER NOT NULL DEFAULT 0,
      rework_quantity INTEGER NOT NULL DEFAULT 0,
      remarks TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      updated_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Audit trail (immutable append-only log)
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      action TEXT NOT NULL,
      module TEXT NOT NULL DEFAULT 'Système',
      table_name TEXT NOT NULL,
      record_id TEXT,
      old_values TEXT,
      new_values TEXT,
      reason TEXT,
      result TEXT NOT NULL DEFAULT 'Succès',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- User access scopes (separates role from station/shift perimeter)
    CREATE TABLE IF NOT EXISTS user_scopes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      station_id TEXT REFERENCES stations(id) ON DELETE CASCADE,
      shift_id TEXT REFERENCES shifts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Temporary delegations (e.g. backup validator when Chef d'Atelier is absent)
    CREATE TABLE IF NOT EXISTS delegations (
      id TEXT PRIMARY KEY,
      delegator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delegate_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_granted TEXT NOT NULL DEFAULT 'chef_atelier',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_production_entries_date ON production_entries(entry_date);
    CREATE INDEX IF NOT EXISTS idx_production_entries_station ON production_entries(station_id);
    CREATE INDEX IF NOT EXISTS idx_production_entries_worker ON production_entries(worker_id);
    CREATE INDEX IF NOT EXISTS idx_quality_defects_date ON quality_defects(entry_date);
    CREATE INDEX IF NOT EXISTS idx_quality_defects_station ON quality_defects(station_id);
    CREATE INDEX IF NOT EXISTS idx_quality_defects_type ON quality_defects(operation_type);
    CREATE INDEX IF NOT EXISTS idx_audit_log_table ON audit_log(table_name, record_id);
    CREATE INDEX IF NOT EXISTS idx_user_scopes_user ON user_scopes(user_id);
    CREATE INDEX IF NOT EXISTS idx_delegations_delegate ON delegations(delegate_id);
  `);

  // Safe migrations for existing databases
  const auditCols = (db.prepare("PRAGMA table_info(audit_log)").all() as any[]).map(c => c.name);
  if (!auditCols.includes('module')) db.exec("ALTER TABLE audit_log ADD COLUMN module TEXT NOT NULL DEFAULT 'Système'");
  if (!auditCols.includes('reason')) db.exec("ALTER TABLE audit_log ADD COLUMN reason TEXT");
  if (!auditCols.includes('result')) db.exec("ALTER TABLE audit_log ADD COLUMN result TEXT NOT NULL DEFAULT 'Succès'");

  const qdCols = (db.prepare("PRAGMA table_info(quality_defects)").all() as any[]).map(c => c.name);
  if (!qdCols.includes('status')) db.exec("ALTER TABLE quality_defects ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'");

  const peSchema = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='production_entries'").get() as any)?.sql || '';
  if (!peSchema.includes('submitted')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE production_entries_new (
        id TEXT PRIMARY KEY,
        entry_date TEXT NOT NULL,
        shift_id TEXT NOT NULL REFERENCES shifts(id),
        hour_slot INTEGER NOT NULL CHECK(hour_slot BETWEEN 1 AND 24),
        station_id TEXT NOT NULL REFERENCES stations(id),
        worker_id TEXT NOT NULL REFERENCES workers(id),
        production_order_id TEXT REFERENCES production_orders(id),
        planned_quantity INTEGER,
        produced_quantity INTEGER NOT NULL DEFAULT 0,
        good_quantity INTEGER NOT NULL DEFAULT 0,
        rejected_quantity INTEGER NOT NULL DEFAULT 0,
        rework_quantity INTEGER NOT NULL DEFAULT 0,
        downtime_minutes INTEGER NOT NULL DEFAULT 0,
        remarks TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','needs_correction','validated','locked')),
        rejection_reason TEXT,
        validated_by TEXT REFERENCES users(id),
        validated_at TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        updated_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(entry_date, shift_id, hour_slot, station_id, worker_id)
      );
      INSERT INTO production_entries_new (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, status, created_by, updated_by, created_at, updated_at)
      SELECT id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, status, created_by, updated_by, created_at, updated_at FROM production_entries;
      DROP TABLE production_entries;
      ALTER TABLE production_entries_new RENAME TO production_entries;
      CREATE INDEX IF NOT EXISTS idx_production_entries_date ON production_entries(entry_date);
      CREATE INDEX IF NOT EXISTS idx_production_entries_station ON production_entries(station_id);
      CREATE INDEX IF NOT EXISTS idx_production_entries_worker ON production_entries(worker_id);
    `);
    db.pragma('foreign_keys = ON');
  }

  // Insert default admin if no admin user exists
  const adminCount = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number };
  if (adminCount.cnt === 0) {
    const { v4: uuidv4 } = require('uuid');
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare(`
      INSERT OR IGNORE INTO users (id, username, password_hash, full_name, role)
      VALUES (?, 'admin', ?, 'Administrateur', 'admin')
    `).run(uuidv4(), hash);

    // Set initial config flags if missing
    db.prepare(`INSERT OR IGNORE INTO app_config (key, value) VALUES ('setup_complete', 'false')`).run();
    db.prepare(`INSERT OR IGNORE INTO app_config (key, value) VALUES ('app_name', 'Reglisse / Sagemcom')`).run();
    db.prepare(`INSERT OR IGNORE INTO app_config (key, value) VALUES ('product_name', 'Reglisse / Sagemcom')`).run();
  }

  console.log('✅ Database initialized');
}
