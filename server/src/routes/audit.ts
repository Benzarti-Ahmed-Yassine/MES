import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireRole('admin'));

router.get('/', (req, res: Response) => {
  const db = getDb();
  const { table, record_id, module, result, limit = 100, offset = 0 } = req.query as any;
  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (table)     { where += ' AND al.table_name = ?'; params.push(table); }
  if (record_id) { where += ' AND al.record_id = ?';  params.push(record_id); }
  if (module)    { where += ' AND al.module = ?';     params.push(module); }
  if (result)    { where += ' AND al.result = ?';     params.push(result); }

  const rows = db.prepare(`
    SELECT al.*, u.username, u.full_name
    FROM audit_log al
    LEFT JOIN users u ON u.id = al.user_id
    ${where}
    ORDER BY al.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, parseInt(limit), parseInt(offset));
  res.json(rows);
});

export default router;
