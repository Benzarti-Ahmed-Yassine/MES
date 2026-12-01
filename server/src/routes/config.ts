import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// App config
router.get('/', (_req, res: Response) => {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_config').all() as { key: string; value: string }[];
  const config: Record<string, string> = {};
  rows.forEach(r => { config[r.key] = r.value; });
  res.json(config);
});

router.put('/', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  const db = getDb();
  const entries = Object.entries(req.body);
  const upsert = db.prepare(`INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, datetime('now'))`);
  const transaction = db.transaction(() => { entries.forEach(([k, v]) => upsert.run(k, String(v))); });
  transaction();
  res.json({ success: true });
});

// Workshops
router.get('/workshops', (_req, res: Response) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM workshops ORDER BY name').all());
});

router.post('/workshops', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { name, description } = req.body;
  if (!name) { res.status(400).json({ error: 'Nom requis' }); return; }
  const { v4: uuidv4 } = require('uuid');
  const id = uuidv4();
  getDb().prepare('INSERT INTO workshops (id, name, description) VALUES (?, ?, ?)').run(id, name, description || null);
  res.json({ id, name, description });
});

router.put('/workshops/:id', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { name, description, active } = req.body;
  getDb().prepare('UPDATE workshops SET name=?, description=?, active=? WHERE id=?').run(name, description || null, active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

router.delete('/workshops/:id', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  getDb().prepare('UPDATE workshops SET active=0 WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// Defect types
router.get('/defect-types', (_req, res: Response) => {
  res.json(getDb().prepare('SELECT * FROM defect_types ORDER BY operation_type, name').all());
});

router.post('/defect-types', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { code, name, description, operation_type } = req.body;
  if (!code || !name || !operation_type) { res.status(400).json({ error: 'Code, nom et type opération requis' }); return; }
  const { v4: uuidv4 } = require('uuid');
  const id = uuidv4();
  try {
    getDb().prepare('INSERT INTO defect_types (id, code, name, description, operation_type) VALUES (?, ?, ?, ?, ?)').run(id, code, name, description || null, operation_type);
    res.json({ id, code, name, description, operation_type });
  } catch (e: any) {
    if (e.message?.includes('UNIQUE')) { res.status(409).json({ error: 'Code déjà utilisé' }); }
    else { res.status(500).json({ error: 'Erreur serveur' }); }
  }
});

router.put('/defect-types/:id', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { code, name, description, operation_type, active } = req.body;
  getDb().prepare('UPDATE defect_types SET code=?, name=?, description=?, operation_type=?, active=? WHERE id=?')
    .run(code, name, description || null, operation_type, active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

router.delete('/defect-types/:id', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  getDb().prepare('UPDATE defect_types SET active=0 WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// Production orders
router.get('/production-orders', (_req, res: Response) => {
  res.json(getDb().prepare('SELECT * FROM production_orders ORDER BY created_at DESC').all());
});

router.post('/production-orders', (req: AuthRequest, res: Response) => {
  const { order_number, description, planned_quantity } = req.body;
  if (!order_number) { res.status(400).json({ error: 'Numéro OF requis' }); return; }
  const { v4: uuidv4 } = require('uuid');
  const id = uuidv4();
  try {
    getDb().prepare('INSERT INTO production_orders (id, order_number, description, planned_quantity) VALUES (?, ?, ?, ?)').run(id, order_number, description || null, planned_quantity || null);
    res.json({ id, order_number, description, planned_quantity });
  } catch (e: any) {
    if (e.message?.includes('UNIQUE')) { res.status(409).json({ error: 'Numéro OF déjà utilisé' }); }
    else { res.status(500).json({ error: 'Erreur serveur' }); }
  }
});

router.put('/production-orders/:id', (req: AuthRequest, res: Response) => {
  const { order_number, description, planned_quantity, status } = req.body;
  getDb().prepare(`UPDATE production_orders SET order_number=?, description=?, planned_quantity=?, status=?, updated_at=datetime('now') WHERE id=?`)
    .run(order_number, description || null, planned_quantity || null, status, req.params.id);
  res.json({ success: true });
});

// Demo data generation (explicitly labeled and removable)
router.post('/demo-data', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  const db = getDb();
  const { v4: uuidv4 } = require('uuid');

  const tx = db.transaction(() => {
    // 1. Create or get demo workshop
    let ws = db.prepare("SELECT id FROM workshops WHERE name LIKE '%[DEMO]%'").get() as any;
    const wsId = ws ? ws.id : uuidv4();
    if (!ws) {
      db.prepare("INSERT INTO workshops (id, name, description) VALUES (?, '[DEMO] Atelier Wi-Fi 7', 'Ligne d''assemblage coques Livebox Wi-Fi 7')").run(wsId);
    }

    // 2. Shifts
    const shiftMatinId = uuidv4();
    const shiftApmId = uuidv4();
    db.prepare("INSERT OR IGNORE INTO shifts (id, workshop_id, name, start_time, end_time) VALUES (?, ?, '[DEMO] Matin', '06:00', '14:00')").run(shiftMatinId, wsId);
    db.prepare("INSERT OR IGNORE INTO shifts (id, workshop_id, name, start_time, end_time) VALUES (?, ?, '[DEMO] Après-Midi', '14:00', '22:00')").run(shiftApmId, wsId);

    // 3. Stations OP7 & OP9
    const op7Id = uuidv4();
    const op9Id = uuidv4();
    db.prepare("INSERT OR IGNORE INTO stations (id, workshop_id, code, name, operation_type, daily_target, hourly_target, takt_time_seconds) VALUES (?, ?, 'OP7-DEMO', '[DEMO] Injection Coque Inférieure', 'OP7', 800, 100, 36.0)").run(op7Id, wsId);
    db.prepare("INSERT OR IGNORE INTO stations (id, workshop_id, code, name, operation_type, daily_target, hourly_target, takt_time_seconds) VALUES (?, ?, 'OP9-DEMO', '[DEMO] Assemblage Coque Supérieure', 'OP9', 750, 95, 37.8)").run(op9Id, wsId);

    // 4. Defect types
    const def1Id = uuidv4();
    const def2Id = uuidv4();
    const def3Id = uuidv4();
    db.prepare("INSERT OR IGNORE INTO defect_types (id, code, name, operation_type) VALUES (?, 'DEMO-BAVURE', '[DEMO] Bavure plastique', 'OP7')").run(def1Id);
    db.prepare("INSERT OR IGNORE INTO defect_types (id, code, name, operation_type) VALUES (?, 'DEMO-RAYURE', '[DEMO] Rayure aspect coque', 'OP9')").run(def2Id);
    db.prepare("INSERT OR IGNORE INTO defect_types (id, code, name, operation_type) VALUES (?, 'DEMO-CLIPS', '[DEMO] Défaut clipsage connecteur', 'OP9')").run(def3Id);

    // 5. Workers
    const w1Id = uuidv4();
    const w2Id = uuidv4();
    db.prepare("INSERT OR IGNORE INTO workers (id, employee_id, full_name, notes) VALUES (?, 'DEMO-001', '[DEMO] Thomas Dupont', 'Polyvalent OP7/OP9')").run(w1Id);
    db.prepare("INSERT OR IGNORE INTO workers (id, employee_id, full_name, notes) VALUES (?, 'DEMO-002', '[DEMO] Sarah Martin', 'Opératrice experte OP9')").run(w2Id);

    // 6. Production Order
    const ofId = uuidv4();
    db.prepare("INSERT OR IGNORE INTO production_orders (id, order_number, description, planned_quantity) VALUES (?, 'OF-DEMO-2024', '[DEMO] Lot 5000 Coques Livebox 7', 5000)").run(ofId);

    // 7. Insert hourly entries for the last 3 days
    const today = new Date();
    for (let d = 2; d >= 0; d--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - d);
      const dateStr = dt.toISOString().split('T')[0];

      // Hours 6 to 13 (Matin)
      for (let h = 6; h <= 13; h++) {
        const prod = 95 + Math.floor(Math.sin(h) * 10);
        const rej = Math.floor(Math.random() * 4);
        const good = prod - rej;
        const ret = Math.floor(Math.random() * 2);
        try {
          db.prepare(`
            INSERT OR IGNORE INTO production_entries (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, 0, '[DEMO] Donnée d''essai', ?)
          `).run(uuidv4(), dateStr, shiftMatinId, h, op7Id, w1Id, ofId, prod, good, rej, ret, req.user!.id);
        } catch {}
      }

      // OP9 entries
      for (let h = 8; h <= 15; h++) {
        const prod = 90 + Math.floor(Math.cos(h) * 8);
        const rej = Math.floor(Math.random() * 5);
        const good = prod - rej;
        const ret = Math.floor(Math.random() * 3);
        try {
          db.prepare(`
            INSERT OR IGNORE INTO production_entries (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, 95, ?, ?, ?, ?, 0, '[DEMO] Donnée d''essai', ?)
          `).run(uuidv4(), dateStr, shiftApmId, h, op9Id, w2Id, ofId, prod, good, rej, ret, req.user!.id);
        } catch {}
      }

      // Quality entries for OP7 & OP9
      try {
        db.prepare(`
          INSERT INTO quality_defects (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, operation_type, defect_type_id, inspected_quantity, conforming_quantity, rejected_quantity, rework_quantity, remarks, created_by)
          VALUES (?, ?, ?, 10, ?, ?, ?, 'OP7', ?, 100, 97, 3, 1, '[DEMO] Contrôle horaire', ?)
        `).run(uuidv4(), dateStr, shiftMatinId, op7Id, w1Id, ofId, def1Id, req.user!.id);
        db.prepare(`
          INSERT INTO quality_defects (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id, operation_type, defect_type_id, inspected_quantity, conforming_quantity, rejected_quantity, rework_quantity, remarks, created_by)
          VALUES (?, ?, ?, 14, ?, ?, ?, 'OP9', ?, 95, 91, 4, 2, '[DEMO] Contrôle aspect', ?)
        `).run(uuidv4(), dateStr, shiftApmId, op9Id, w2Id, ofId, def2Id, req.user!.id);
      } catch {}
    }

    db.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES ('setup_complete', 'true')").run();
  });

  tx();
  res.json({ success: true, message: 'Jeu de données démo généré' });
});

router.delete('/demo-data', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  const db = getDb();
  const tx = db.transaction(() => {
    // 1. Delete production entries (both marked [DEMO] and any entry linked to demo entities)
    db.prepare(`
      DELETE FROM production_entries 
      WHERE remarks LIKE '%[DEMO]%'
         OR worker_id IN (SELECT id FROM workers WHERE employee_id LIKE 'DEMO-%')
         OR station_id IN (SELECT id FROM stations WHERE code LIKE '%DEMO%')
         OR shift_id IN (SELECT id FROM shifts WHERE name LIKE '%[DEMO]%')
         OR production_order_id IN (SELECT id FROM production_orders WHERE order_number LIKE 'OF-DEMO-%')
    `).run();

    // 2. Delete quality defects (both marked [DEMO] and any linked to demo entities)
    db.prepare(`
      DELETE FROM quality_defects 
      WHERE remarks LIKE '%[DEMO]%'
         OR worker_id IN (SELECT id FROM workers WHERE employee_id LIKE 'DEMO-%')
         OR station_id IN (SELECT id FROM stations WHERE code LIKE '%DEMO%')
         OR defect_type_id IN (SELECT id FROM defect_types WHERE code LIKE 'DEMO-%')
         OR shift_id IN (SELECT id FROM shifts WHERE name LIKE '%[DEMO]%')
         OR production_order_id IN (SELECT id FROM production_orders WHERE order_number LIKE 'OF-DEMO-%')
    `).run();

    // 3. Delete worker station assignments linked to demo workers or stations
    db.prepare(`
      DELETE FROM worker_station_assignments 
      WHERE worker_id IN (SELECT id FROM workers WHERE employee_id LIKE 'DEMO-%')
         OR station_id IN (SELECT id FROM stations WHERE code LIKE '%DEMO%')
    `).run();

    // 4. Delete demo workers
    db.prepare("DELETE FROM workers WHERE employee_id LIKE 'DEMO-%'").run();

    // 5. Delete demo defect types
    db.prepare("DELETE FROM defect_types WHERE code LIKE 'DEMO-%'").run();

    // 6. Delete demo production orders
    db.prepare("DELETE FROM production_orders WHERE order_number LIKE 'OF-DEMO-%'").run();

    // 7. Delete demo stations
    db.prepare("DELETE FROM stations WHERE code LIKE '%DEMO%'").run();

    // 8. Delete demo shifts
    db.prepare("DELETE FROM shifts WHERE name LIKE '%[DEMO]%'").run();

    // 9. Delete demo workshops
    db.prepare("DELETE FROM workshops WHERE name LIKE '%[DEMO]%'").run();
  });
  tx();
  res.json({ success: true, message: 'Données démo supprimées' });
});

// Factory Reset Preview: returns exact counts of records to be wiped
router.get('/reset-preview', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  const db = getDb();
  res.json({
    production_entries: (db.prepare('SELECT COUNT(*) as c FROM production_entries').get() as any).c,
    quality_defects: (db.prepare('SELECT COUNT(*) as c FROM quality_defects').get() as any).c,
    stations: (db.prepare('SELECT COUNT(*) as c FROM stations').get() as any).c,
    workers: (db.prepare('SELECT COUNT(*) as c FROM workers').get() as any).c,
    shifts: (db.prepare('SELECT COUNT(*) as c FROM shifts').get() as any).c,
    defect_types: (db.prepare('SELECT COUNT(*) as c FROM defect_types').get() as any).c,
    production_orders: (db.prepare('SELECT COUNT(*) as c FROM production_orders').get() as any).c,
    users_to_delete: (db.prepare('SELECT COUNT(*) as c FROM users WHERE id != ?').get(req.user!.id) as any).c,
  });
});

// Factory Reset: requires password verification + automatic backup before wiping
router.post('/reset-workshop', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé. Réservé à l\'administrateur.' }); return; }
  const { password } = req.body || {};
  if (!password) { res.status(400).json({ error: 'Mot de passe administrateur requis pour confirmer le RESET.' }); return; }

  const db = getDb();
  const bcrypt = require('bcryptjs');
  const adminUser = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as any;
  if (!adminUser || !bcrypt.compareSync(password, adminUser.password_hash)) {
    res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
    return;
  }

  // Create automatic backup before wiping
  const fs = require('fs');
  const path = require('path');
  const { DB_PATH, logAudit } = require('../database');
  const backupDir = path.join(path.dirname(DB_PATH), 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `backup-before-reset-${stamp}.db`);
  try {
    db.pragma('wal_checkpoint(FULL)');
    fs.copyFileSync(DB_PATH, backupFile);
  } catch (err) {
    console.error('Backup warning:', err);
  }

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM production_entries").run();
    db.prepare("DELETE FROM quality_defects").run();
    db.prepare("DELETE FROM worker_station_assignments").run();
    db.prepare("DELETE FROM workers").run();
    db.prepare("DELETE FROM stations").run();
    db.prepare("DELETE FROM defect_types").run();
    db.prepare("DELETE FROM production_orders").run();
    db.prepare("DELETE FROM shifts").run();
    db.prepare("DELETE FROM workshops").run();
    db.prepare("DELETE FROM user_scopes WHERE user_id != ?").run(req.user!.id);
    db.prepare("DELETE FROM delegations").run();
    db.prepare("DELETE FROM users WHERE id != ?").run(req.user!.id);
    db.prepare("INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES ('setup_complete', 'false', datetime('now'))").run();
  });

  tx();
  logAudit({
    userId: req.user!.id,
    action: 'RESET',
    module: 'Administration',
    tableName: 'workshop',
    recordId: 'all',
    newValues: { backupFile },
    reason: 'Remise à zéro complète de l’atelier (sauvegarde automatique effectuée)',
  });
  res.json({ success: true, message: "L'atelier a été remis à zéro avec succès.", backupFile });
});

export default router;
