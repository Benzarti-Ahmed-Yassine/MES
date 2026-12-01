import { Router, Response } from 'express';
import { getDb, logAudit } from '../database';
import { authenticate, AuthRequest, hasRole, requireRole } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
router.use(authenticate);

router.get('/', (_req, res: Response) => {
  const db = getDb();
  const workers = db.prepare(`
    SELECT w.*,
      GROUP_CONCAT(s.id) as station_ids,
      GROUP_CONCAT(s.name) as station_names,
      GROUP_CONCAT(s.code) as station_codes,
      GROUP_CONCAT(wsa.is_primary) as is_primary_flags
    FROM workers w
    LEFT JOIN worker_station_assignments wsa ON wsa.worker_id = w.id
    LEFT JOIN stations s ON s.id = wsa.station_id
    GROUP BY w.id
    ORDER BY w.full_name
  `).all() as any[];

  const result = workers.map(w => ({
    ...w,
    stations: w.station_ids ? w.station_ids.split(',').map((id: string, i: number) => ({
      id,
      name: w.station_names.split(',')[i],
      code: w.station_codes.split(',')[i],
      isPrimary: w.is_primary_flags.split(',')[i] === '1'
    })) : []
  }));
  res.json(result);
});

router.get('/:id', (req, res: Response) => {
  const db = getDb();
  const worker = db.prepare('SELECT * FROM workers WHERE id = ?').get(req.params.id);
  if (!worker) { res.status(404).json({ error: 'Opérateur non trouvé' }); return; }
  const assignments = db.prepare(`
    SELECT wsa.*, s.name as station_name, s.code as station_code
    FROM worker_station_assignments wsa
    JOIN stations s ON s.id = wsa.station_id
    WHERE wsa.worker_id = ?
  `).all(req.params.id);
  res.json({ ...worker, assignments });
});

// Admin ONLY can create new operators with their coordinates
router.post('/', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { employee_id, full_name, notes, station_ids } = req.body;
  if (!employee_id || !full_name) { res.status(400).json({ error: 'Matricule et nom complet requis' }); return; }
  const db = getDb();
  const id = uuidv4();
  try {
    db.prepare('INSERT INTO workers (id, employee_id, full_name, notes) VALUES (?, ?, ?, ?)').run(id, employee_id, full_name, notes || null);
    if (station_ids?.length) {
      const ins = db.prepare('INSERT INTO worker_station_assignments (id, worker_id, station_id, is_primary) VALUES (?, ?, ?, ?)');
      station_ids.forEach((sid: string, i: number) => ins.run(uuidv4(), id, sid, i === 0 ? 1 : 0));
    }
    logAudit({
      userId: req.user!.id,
      action: 'INSERT',
      module: 'Administration',
      tableName: 'workers',
      recordId: id,
      newValues: { employee_id, full_name, station_ids: station_ids || [] },
      reason: 'Création d’un nouvel opérateur (coordonnées)',
    });
    res.json({ id, employee_id, full_name });
  } catch (e: any) {
    if (e.message?.includes('UNIQUE')) { res.status(409).json({ error: 'Matricule déjà utilisé' }); }
    else { res.status(500).json({ error: 'Erreur serveur' }); }
  }
});

// Admin can edit full operator details; Chef d'Atelier can rectify station positions only
router.put('/:id', (req: AuthRequest, res: Response) => {
  const isAdmin = hasRole(req, 'admin');
  const isChef = hasRole(req, 'chef_atelier', 'responsable_atelier');
  if (!isAdmin && !isChef) {
    res.status(403).json({ error: 'Accès refusé' });
    return;
  }

  const { employee_id, full_name, active, notes, station_ids } = req.body;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM workers WHERE id = ?').get(req.params.id) as any;
  if (!existing) { res.status(404).json({ error: 'Opérateur non trouvé' }); return; }

  const oldStations = (db.prepare('SELECT station_id FROM worker_station_assignments WHERE worker_id = ?').all(req.params.id) as any[]).map(r => r.station_id);

  if (isAdmin) {
    db.prepare(`UPDATE workers SET employee_id=?, full_name=?, active=?, notes=?, updated_at=datetime('now') WHERE id=?`)
      .run(employee_id ?? existing.employee_id, full_name ?? existing.full_name, active !== undefined ? (active ? 1 : 0) : existing.active, notes !== undefined ? (notes || null) : existing.notes, req.params.id);
  }

  if (station_ids !== undefined) {
    db.prepare('DELETE FROM worker_station_assignments WHERE worker_id=?').run(req.params.id);
    if (station_ids?.length) {
      const ins = db.prepare('INSERT INTO worker_station_assignments (id, worker_id, station_id, is_primary) VALUES (?, ?, ?, ?)');
      station_ids.forEach((sid: string, i: number) => ins.run(uuidv4(), req.params.id, sid, i === 0 ? 1 : 0));
    }
  }

  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: isAdmin ? 'Administration' : 'Atelier',
    tableName: 'workers',
    recordId: req.params.id,
    oldValues: { full_name: existing.full_name, station_ids: oldStations },
    newValues: { full_name: isAdmin ? (full_name ?? existing.full_name) : existing.full_name, station_ids: station_ids ?? oldStations },
    reason: isAdmin ? 'Modification opérateur' : 'Rectification des postes/positions par le Chef d’Atelier',
  });

  res.json({ success: true });
});

router.delete('/:id', requireRole('admin'), (req: AuthRequest, res: Response) => {
  getDb().prepare('UPDATE workers SET active=0 WHERE id=?').run(req.params.id);
  logAudit({
    userId: req.user!.id,
    action: 'DELETE',
    module: 'Administration',
    tableName: 'workers',
    recordId: req.params.id,
    reason: 'Désactivation opérateur',
  });
  res.json({ success: true });
});

// Worker stats
router.get('/:id/stats', (req, res: Response) => {
  const db = getDb();
  const { from, to } = req.query;
  let query = `
    SELECT
      entry_date,
      station_id,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      SUM(rework_quantity) as total_rework
    FROM production_entries
    WHERE worker_id = ?
  `;
  const params: any[] = [req.params.id];
  if (from) { query += ' AND entry_date >= ?'; params.push(from); }
  if (to) { query += ' AND entry_date <= ?'; params.push(to); }
  query += ' GROUP BY entry_date, station_id ORDER BY entry_date DESC';
  res.json(db.prepare(query).all(...params));
});

export default router;
