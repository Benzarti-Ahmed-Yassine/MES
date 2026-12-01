import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
router.use(authenticate);

router.get('/', (_req, res: Response) => {
  const db = getDb();
  const stations = db.prepare(`
    SELECT s.*, w.name as workshop_name
    FROM stations s
    LEFT JOIN workshops w ON w.id = s.workshop_id
    ORDER BY 
      CASE 
        WHEN s.code GLOB 'OP[0-9]*' THEN CAST(SUBSTR(s.code, 3) AS INTEGER)
        WHEN s.code GLOB '[0-9]*' THEN CAST(s.code AS INTEGER)
        ELSE 9999 
      END,
      s.code
  `).all();
  res.json(stations);
});

router.post('/', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { workshop_id, code, name, description, operation_type, daily_target, hourly_target, takt_time_seconds } = req.body;
  if (!code || !name) { res.status(400).json({ error: 'Code et nom requis' }); return; }
  const id = uuidv4();
  try {
    getDb().prepare(`
      INSERT INTO stations (id, workshop_id, code, name, description, operation_type, daily_target, hourly_target, takt_time_seconds)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, workshop_id || null, code, name, description || null, operation_type || 'ALL', daily_target || null, hourly_target || null, takt_time_seconds || null);
    res.json({ id, code, name });
  } catch (e: any) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.put('/:id', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { workshop_id, code, name, description, operation_type, daily_target, hourly_target, takt_time_seconds, active } = req.body;
  getDb().prepare(`
    UPDATE stations SET workshop_id=?, code=?, name=?, description=?, operation_type=?, daily_target=?, hourly_target=?, takt_time_seconds=?, active=?, updated_at=datetime('now') WHERE id=?
  `).run(workshop_id || null, code, name, description || null, operation_type || 'ALL', daily_target || null, hourly_target || null, takt_time_seconds || null, active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  getDb().prepare('UPDATE stations SET active=0 WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// Station production stats
router.get('/:id/stats', (req, res: Response) => {
  const db = getDb();
  const { from, to } = req.query;
  let query = `
    SELECT 
      entry_date,
      hour_slot,
      worker_id,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      SUM(rework_quantity) as total_rework
    FROM production_entries WHERE station_id = ?
  `;
  const params: any[] = [req.params.id];
  if (from) { query += ' AND entry_date >= ?'; params.push(from); }
  if (to) { query += ' AND entry_date <= ?'; params.push(to); }
  query += ' GROUP BY entry_date, hour_slot, worker_id ORDER BY entry_date DESC, hour_slot';
  res.json(db.prepare(query).all(...params));
});

export default router;
