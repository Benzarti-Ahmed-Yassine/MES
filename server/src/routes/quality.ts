import { Router, Response } from 'express';
import { getDb, logAudit } from '../database';
import { authenticate, AuthRequest, requireRole } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
router.use(authenticate);

router.get('/', (req, res: Response) => {
  const db = getDb();
  const { from, to, station_id, worker_id, operation_type, shift_id } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (from) { where += ' AND qd.entry_date >= ?'; params.push(from); }
  if (to) { where += ' AND qd.entry_date <= ?'; params.push(to); }
  if (station_id) { where += ' AND qd.station_id = ?'; params.push(station_id); }
  if (worker_id) { where += ' AND qd.worker_id = ?'; params.push(worker_id); }
  if (operation_type) { where += ' AND qd.operation_type = ?'; params.push(operation_type); }
  if (shift_id) { where += ' AND qd.shift_id = ?'; params.push(shift_id); }

  const rows = db.prepare(`
    SELECT qd.*,
      s.name as station_name, s.code as station_code,
      w.full_name as worker_name,
      dt.name as defect_type_name, dt.code as defect_type_code,
      sh.name as shift_name,
      po.order_number
    FROM quality_defects qd
    JOIN stations s ON s.id = qd.station_id
    LEFT JOIN workers w ON w.id = qd.worker_id
    JOIN defect_types dt ON dt.id = qd.defect_type_id
    LEFT JOIN shifts sh ON sh.id = qd.shift_id
    LEFT JOIN production_orders po ON po.id = qd.production_order_id
    ${where}
    ORDER BY qd.entry_date DESC, qd.hour_slot
  `).all(...params);
  res.json(rows);
});

// Batch save for quality grid
router.post('/batch', requireRole('qualite', 'controleur', 'qualite_*', 'controleur_*'), (req: AuthRequest, res: Response) => {
  const { entries } = req.body as { entries: any[] };
  if (!Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: "Liste d'entrées requise" }); return;
  }
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO quality_defects (
      id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
      operation_type, defect_type_id, inspected_quantity, conforming_quantity, rejected_quantity, rework_quantity, remarks, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const e of entries) {
      if (!e.entry_date || !e.station_id || !e.operation_type || !e.defect_type_id) continue;
      insert.run(
        e.id || uuidv4(), e.entry_date, e.shift_id || null, e.hour_slot || null, e.station_id,
        e.worker_id || null, e.production_order_id || null, e.operation_type, e.defect_type_id,
        e.inspected_quantity || 0, e.conforming_quantity || 0, e.rejected_quantity || 0,
        e.rework_quantity || 0, e.remarks || null, req.user!.id
      );
    }
  });

  try {
    tx();
    res.json({ success: true, count: entries.length });
  } catch (err: any) {
    res.status(500).json({ error: 'Erreur lors de la sauvegarde : ' + err.message });
  }
});

router.post('/', requireRole('qualite', 'controleur', 'qualite_*', 'controleur_*'), (req: AuthRequest, res: Response) => {
  const { entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
    operation_type, defect_type_id, inspected_quantity, conforming_quantity, rejected_quantity, rework_quantity, remarks } = req.body;

  if (!entry_date || !station_id || !operation_type || !defect_type_id) {
    res.status(400).json({ error: 'Date, poste, type opération et type défaut requis' }); return;
  }
  if (req.user!.stationScopes && req.user!.stationScopes.length > 0 && !req.user!.stationScopes.includes(station_id)) {
    res.status(403).json({ error: 'Accès refusé : ce poste ne fait pas partie de votre périmètre qualité.' });
    return;
  }
  const id = uuidv4();
  try {
    getDb().prepare(`
      INSERT INTO quality_defects (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
        operation_type, defect_type_id, inspected_quantity, conforming_quantity, rejected_quantity, rework_quantity, remarks, status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
    `).run(id, entry_date, shift_id || null, hour_slot || null, station_id, worker_id || null, production_order_id || null,
      operation_type, defect_type_id, inspected_quantity || 0, conforming_quantity || 0, rejected_quantity || 0, rework_quantity || 0, remarks || null, req.user!.id);

    logAudit({
      userId: req.user!.id,
      action: 'INSERT',
      module: 'Qualité',
      tableName: 'quality_defects',
      recordId: id,
      newValues: { date: entry_date, station_id, inspected: inspected_quantity, rejected: rejected_quantity, rework: rework_quantity },
      reason: 'Déclaration d’inspection qualité',
    });
    res.json({ id, success: true });
  } catch (e: any) {
    res.status(500).json({ error: 'Erreur serveur: ' + e.message });
  }
});

router.put('/:id', requireRole('qualite', 'controleur', 'qualite_*', 'controleur_*', 'chef_atelier', 'admin'), (req: AuthRequest, res: Response) => {
  const e = req.body;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM quality_defects WHERE id=?').get(req.params.id) as any;
  if (!existing) { res.status(404).json({ error: 'Inspection non trouvée' }); return; }
  if (existing.status === 'locked' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Inspection clôturée : modification impossible' }); return;
  }
  db.prepare(`
    UPDATE quality_defects SET
      defect_type_id=?, inspected_quantity=?, conforming_quantity=?, rejected_quantity=?,
      rework_quantity=?, remarks=?, updated_by=?, updated_at=datetime('now')
    WHERE id=?
  `).run(e.defect_type_id || existing.defect_type_id, e.inspected_quantity || 0, e.conforming_quantity || 0,
    e.rejected_quantity || 0, e.rework_quantity || 0, e.remarks || null, req.user!.id, req.params.id);

  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: 'Qualité',
    tableName: 'quality_defects',
    recordId: req.params.id,
    oldValues: { inspected: existing.inspected_quantity, rejected: existing.rejected_quantity, rework: existing.rework_quantity },
    newValues: { inspected: e.inspected_quantity, rejected: e.rejected_quantity, rework: e.rework_quantity },
    reason: e.reason || 'Correction d’inspection non clôturée',
  });
  res.json({ success: true });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  getDb().prepare('DELETE FROM quality_defects WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// Pareto data
router.get('/pareto', (req, res: Response) => {
  const db = getDb();
  const { from, to, operation_type, station_id } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (from) { where += ' AND qd.entry_date >= ?'; params.push(from); }
  if (to) { where += ' AND qd.entry_date <= ?'; params.push(to); }
  if (operation_type) { where += ' AND qd.operation_type = ?'; params.push(operation_type); }
  if (station_id) { where += ' AND qd.station_id = ?'; params.push(station_id); }

  const rows = db.prepare(`
    SELECT dt.name as defect_name, dt.code as defect_code, dt.operation_type,
      SUM(qd.rejected_quantity) as total_rejected,
      SUM(qd.rework_quantity) as total_rework,
      COUNT(*) as occurrence_count
    FROM quality_defects qd
    JOIN defect_types dt ON dt.id = qd.defect_type_id
    ${where}
    GROUP BY qd.defect_type_id
    ORDER BY total_rejected DESC
  `).all(...params) as any[];

  const totalRejected = rows.reduce((s, r) => s + r.total_rejected, 0);
  let cumulative = 0;
  const pareto = rows.map(r => {
    cumulative += r.total_rejected;
    return { ...r, percentage: totalRejected ? (r.total_rejected / totalRejected * 100).toFixed(1) : '0', cumulative_pct: totalRejected ? (cumulative / totalRejected * 100).toFixed(1) : '0' };
  });
  res.json(pareto);
});

// Trend
router.get('/trend', (req, res: Response) => {
  const db = getDb();
  const { from, to, operation_type, station_id } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (from) { where += ' AND entry_date >= ?'; params.push(from); }
  if (to) { where += ' AND entry_date <= ?'; params.push(to); }
  if (operation_type) { where += ' AND operation_type = ?'; params.push(operation_type); }
  if (station_id) { where += ' AND station_id = ?'; params.push(station_id); }

  const rows = db.prepare(`
    SELECT entry_date, operation_type,
      SUM(inspected_quantity) as total_inspected,
      SUM(rejected_quantity) as total_rejected,
      SUM(rework_quantity) as total_rework
    FROM quality_defects ${where}
    GROUP BY entry_date, operation_type
    ORDER BY entry_date
  `).all(...params);
  res.json(rows);
});

export default router;
