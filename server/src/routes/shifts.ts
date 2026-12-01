import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
router.use(authenticate);

router.get('/', (_req, res: Response) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM shifts WHERE active=1 ORDER BY start_time').all());
});

router.post('/', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { workshop_id, name, start_time, end_time } = req.body;
  if (!name || !start_time || !end_time) { res.status(400).json({ error: 'Nom, début et fin requis' }); return; }
  const id = uuidv4();
  getDb().prepare('INSERT INTO shifts (id, workshop_id, name, start_time, end_time) VALUES (?, ?, ?, ?, ?)').run(id, workshop_id || null, name, start_time, end_time);
  res.json({ id, name, start_time, end_time });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
  if (!['admin', 'chef_atelier'].includes(req.user!.role)) { res.status(403).json({ error: 'Accès refusé' }); return; }
  const { name, start_time, end_time, active } = req.body;
  getDb().prepare('UPDATE shifts SET name=?, start_time=?, end_time=?, active=? WHERE id=?').run(name, start_time, end_time, active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'admin') { res.status(403).json({ error: 'Accès refusé' }); return; }
  getDb().prepare('UPDATE shifts SET active=0 WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

export default router;
