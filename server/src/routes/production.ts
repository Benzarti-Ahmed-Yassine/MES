import { Router, Response } from 'express';
import { getDb, logAudit } from '../database';
import { authenticate, AuthRequest, requireRole, hasRole } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
router.use(authenticate);

function buildFilter(query: Record<string, any>) {
  const conditions: string[] = [];
  const params: any[] = [];
  if (query.from) { conditions.push('pe.entry_date >= ?'); params.push(query.from); }
  if (query.to) { conditions.push('pe.entry_date <= ?'); params.push(query.to); }
  if (query.station_id) { conditions.push('pe.station_id = ?'); params.push(query.station_id); }
  if (query.worker_id) { conditions.push('pe.worker_id = ?'); params.push(query.worker_id); }
  if (query.shift_id) { conditions.push('pe.shift_id = ?'); params.push(query.shift_id); }
  if (query.production_order_id) { conditions.push('pe.production_order_id = ?'); params.push(query.production_order_id); }
  return { conditions, params };
}

router.get('/', (req, res: Response) => {
  const db = getDb();
  const { conditions, params } = buildFilter(req.query as any);
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
  const entries = db.prepare(`
    SELECT pe.*,
      s.name as station_name, s.code as station_code,
      w.full_name as worker_name, w.employee_id,
      sh.name as shift_name,
      po.order_number,
      u.username as created_by_username
    FROM production_entries pe
    JOIN stations s ON s.id = pe.station_id
    JOIN workers w ON w.id = pe.worker_id
    JOIN shifts sh ON sh.id = pe.shift_id
    LEFT JOIN production_orders po ON po.id = pe.production_order_id
    LEFT JOIN users u ON u.id = pe.created_by
    ${where}
    ORDER BY pe.entry_date DESC, pe.hour_slot ASC
  `).all(...params);
  res.json(entries);
});

// Batch save/upsert for grid entry format (Agents de saisie uniquement)
router.post('/batch', requireRole('operateur_prod', 'saisie_prod', 'operateur'), (req: AuthRequest, res: Response) => {
  const { entries, submit } = req.body as { entries: any[]; submit?: boolean };
  if (!Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: "Liste d'entrées requise" }); return;
  }
  const db = getDb();
  const targetStatus = submit ? 'submitted' : 'draft';

  const findExisting = db.prepare(`
    SELECT id, produced_quantity, rejected_quantity, status FROM production_entries
    WHERE entry_date = ? AND shift_id = ? AND hour_slot = ? AND station_id = ? AND worker_id = ?
  `);

  const insertStmt = db.prepare(`
    INSERT INTO production_entries (
      id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
      planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, status, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateStmt = db.prepare(`
    UPDATE production_entries SET
      production_order_id = ?, planned_quantity = ?, produced_quantity = ?, good_quantity = ?,
      rejected_quantity = ?, rework_quantity = ?, downtime_minutes = ?, remarks = ?,
      status = ?, rejection_reason = CASE WHEN ? = 'submitted' THEN NULL ELSE rejection_reason END,
      updated_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `);

  let savedCount = 0;
  let skippedLocked = 0;

  const tx = db.transaction(() => {
    for (const e of entries) {
      if (!e.entry_date || !e.shift_id || e.hour_slot === undefined || !e.station_id || !e.worker_id) continue;
      const existing = findExisting.get(e.entry_date, e.shift_id, e.hour_slot, e.station_id, e.worker_id) as any;

      if (existing) {
        if (['submitted', 'validated', 'locked'].includes(existing.status)) {
          skippedLocked++;
          continue;
        }
        updateStmt.run(
          e.production_order_id || null, e.planned_quantity || null, e.produced_quantity || 0,
          e.good_quantity || 0, e.rejected_quantity || 0, e.rework_quantity || 0,
          e.downtime_minutes || 0, e.remarks || null, targetStatus, targetStatus, req.user!.id, existing.id
        );
        logAudit({
          userId: req.user!.id,
          action: 'UPDATE',
          module: 'Production',
          tableName: 'production_entries',
          recordId: existing.id,
          oldValues: { produced: existing.produced_quantity, rejected: existing.rejected_quantity, status: existing.status },
          newValues: { produced: e.produced_quantity || 0, rejected: e.rejected_quantity || 0, status: targetStatus },
          reason: submit ? 'Soumission au Chef d’Atelier' : 'Modification brouillon / correction',
        });
        savedCount++;
      } else {
        const newId = e.id || uuidv4();
        insertStmt.run(
          newId, e.entry_date, e.shift_id, e.hour_slot, e.station_id, e.worker_id,
          e.production_order_id || null, e.planned_quantity || null, e.produced_quantity || 0,
          e.good_quantity || 0, e.rejected_quantity || 0, e.rework_quantity || 0,
          e.downtime_minutes || 0, e.remarks || null, targetStatus, req.user!.id
        );
        logAudit({
          userId: req.user!.id,
          action: 'INSERT',
          module: 'Production',
          tableName: 'production_entries',
          recordId: newId,
          newValues: { date: e.entry_date, hour: e.hour_slot, produced: e.produced_quantity || 0, status: targetStatus },
          reason: submit ? 'Saisie et soumission horaire' : 'Saisie horaire (brouillon)',
        });
        savedCount++;
      }
    }
  });

  try {
    tx();
    res.json({ success: true, count: savedCount, skippedLocked });
  } catch (err: any) {
    res.status(500).json({ error: 'Erreur lors de la sauvegarde : ' + err.message });
  }
});

router.post('/', requireRole('operateur_prod', 'saisie_prod', 'operateur'), (req: AuthRequest, res: Response) => {
  const { entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
    planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks } = req.body;

  if (!entry_date || !shift_id || !hour_slot || !station_id || !worker_id) {
    res.status(400).json({ error: 'Date, équipe, heure, poste et opérateur requis' }); return;
  }
  const id = uuidv4();
  try {
    getDb().prepare(`
      INSERT INTO production_entries (id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id,
        planned_quantity, produced_quantity, good_quantity, rejected_quantity, rework_quantity, downtime_minutes, remarks, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, entry_date, shift_id, hour_slot, station_id, worker_id, production_order_id || null,
      planned_quantity || null, produced_quantity || 0, good_quantity || 0, rejected_quantity || 0,
      rework_quantity || 0, downtime_minutes || 0, remarks || null, req.user!.id);
    res.json({ id, success: true });
  } catch (e: any) {
    if (e.message?.includes('UNIQUE')) {
      res.status(409).json({ error: 'Une entrée existe déjà pour cette heure, ce poste et cet opérateur' });
    } else {
      res.status(500).json({ error: 'Erreur serveur: ' + e.message });
    }
  }
});

router.put('/:id', requireRole('admin', 'chef_atelier', 'responsable_atelier'), (req: AuthRequest, res: Response) => {
  const e = req.body;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM production_entries WHERE id=?').get(req.params.id) as any;
  if (!existing) { res.status(404).json({ error: 'Entrée non trouvée' }); return; }
  if (existing.status === 'locked' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Entrée verrouillée : modification impossible' }); return;
  }
  db.prepare(`
    UPDATE production_entries SET
      planned_quantity=?, produced_quantity=?, good_quantity=?, rejected_quantity=?,
      rework_quantity=?, downtime_minutes=?, remarks=?, status=?, updated_by=?, updated_at=datetime('now')
    WHERE id=?
  `).run(e.planned_quantity || null, e.produced_quantity || 0, e.good_quantity || 0,
    e.rejected_quantity || 0, e.rework_quantity || 0, e.downtime_minutes || 0,
    e.remarks || null, e.status || existing.status, req.user!.id, req.params.id);

  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: 'Production',
    tableName: 'production_entries',
    recordId: req.params.id,
    oldValues: { produced: existing.produced_quantity, good: existing.good_quantity, rejected: existing.rejected_quantity, status: existing.status },
    newValues: { produced: e.produced_quantity, good: e.good_quantity, rejected: e.rejected_quantity, status: e.status || existing.status },
    reason: e.reason || 'Correction exceptionnelle superviseur',
  });
  res.json({ success: true });
});

router.delete('/:id', requireRole('admin', 'chef_atelier', 'responsable_atelier'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM production_entries WHERE id=?').get(req.params.id) as any;
  if (!existing) { res.status(404).json({ error: 'Entrée non trouvée' }); return; }
  if (existing.status === 'locked' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Entrée verrouillée' }); return;
  }
  db.prepare('DELETE FROM production_entries WHERE id=?').run(req.params.id);
  logAudit({
    userId: req.user!.id,
    action: 'DELETE',
    module: 'Production',
    tableName: 'production_entries',
    recordId: req.params.id,
    oldValues: { date: existing.entry_date, hour: existing.hour_slot, produced: existing.produced_quantity },
    reason: 'Suppression d’entrée de production',
  });
  res.json({ success: true });
});

// Validate / Reject for correction / Lock entry (with Segregation of Duties)
router.post('/:id/validate', requireRole('admin', 'chef_atelier', 'responsable_atelier'), (req: AuthRequest, res: Response) => {
  const { status = 'validated', reason } = req.body;
  const allowed = ['validated', 'locked', 'needs_correction'];
  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Statut de validation invalide' }); return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM production_entries WHERE id=?').get(req.params.id) as any;
  if (!existing) { res.status(404).json({ error: 'Entrée non trouvée' }); return; }

  // Segregation of Duties (SoD): celui qui saisit ne peut pas valider sa propre saisie
  if (existing.created_by === req.user!.id && status === 'validated') {
    logAudit({
      userId: req.user!.id,
      action: 'SOD_BLOCKED',
      module: 'Sécurité',
      tableName: 'production_entries',
      recordId: req.params.id,
      reason: 'Tentative d’auto-validation bloquée par la séparation des tâches (SoD)',
      result: 'Refusé',
    });
    res.status(403).json({ error: 'Séparation des tâches (SoD) : vous ne pouvez pas valider votre propre saisie.' });
    return;
  }

  if (status === 'needs_correction' && (!reason || !String(reason).trim())) {
    res.status(400).json({ error: 'Un motif explicite est obligatoire pour renvoyer une saisie en correction.' });
    return;
  }

  db.prepare(`
    UPDATE production_entries
    SET status=?, rejection_reason=?, validated_by=?, validated_at=datetime('now'), updated_by=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    status,
    status === 'needs_correction' ? String(reason).trim() : null,
    status === 'validated' || status === 'locked' ? req.user!.id : null,
    req.user!.id,
    req.params.id
  );

  logAudit({
    userId: req.user!.id,
    action: status === 'needs_correction' ? 'REJECT_CORRECTION' : status === 'locked' ? 'LOCK' : 'VALIDATE',
    module: 'Production',
    tableName: 'production_entries',
    recordId: req.params.id,
    oldValues: { status: existing.status },
    newValues: { status },
    reason: reason || (status === 'locked' ? 'Clôture / Verrouillage' : 'Validation de la saisie'),
  });
  res.json({ success: true });
});

// Daily totals per worker
router.get('/daily-summary', (req, res: Response) => {
  const db = getDb();
  const { from, to, station_id, worker_id, shift_id } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (from) { where += ' AND entry_date >= ?'; params.push(from); }
  if (to) { where += ' AND entry_date <= ?'; params.push(to); }
  if (station_id) { where += ' AND station_id = ?'; params.push(station_id); }
  if (worker_id) { where += ' AND worker_id = ?'; params.push(worker_id); }
  if (shift_id) { where += ' AND shift_id = ?'; params.push(shift_id); }

  const rows = db.prepare(`
    SELECT
      pe.entry_date, pe.worker_id, pe.station_id, pe.shift_id,
      w.full_name as worker_name, w.employee_id,
      s.name as station_name, s.code as station_code, s.daily_target, s.hourly_target,
      sh.name as shift_name,
      COUNT(*) as hours_worked,
      SUM(pe.produced_quantity) as total_produced,
      SUM(pe.good_quantity) as total_good,
      SUM(pe.rejected_quantity) as total_rejected,
      SUM(pe.rework_quantity) as total_rework,
      SUM(pe.downtime_minutes) as total_downtime
    FROM production_entries pe
    JOIN workers w ON w.id = pe.worker_id
    JOIN stations s ON s.id = pe.station_id
    JOIN shifts sh ON sh.id = pe.shift_id
    ${where}
    GROUP BY pe.entry_date, pe.worker_id, pe.station_id, pe.shift_id
    ORDER BY pe.entry_date DESC, w.full_name
  `).all(...params);
  res.json(rows);
});

// Hourly trend
router.get('/hourly-trend', (req, res: Response) => {
  const db = getDb();
  const { date, station_id, shift_id } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (date) { where += ' AND entry_date = ?'; params.push(date); }
  if (station_id) { where += ' AND station_id = ?'; params.push(station_id); }
  if (shift_id) { where += ' AND shift_id = ?'; params.push(shift_id); }

  const rows = db.prepare(`
    SELECT hour_slot,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      s.hourly_target
    FROM production_entries pe
    JOIN stations s ON s.id = pe.station_id
    ${where}
    GROUP BY hour_slot
    ORDER BY hour_slot
  `).all(...params);
  res.json(rows);
});

export default router;
