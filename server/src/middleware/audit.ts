import { Request, Response, NextFunction } from 'express';
import { getDb } from '../database';
import { AuthRequest } from './auth';
import { v4 as uuidv4 } from 'uuid';

export function auditLog(action: string, tableName: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const originalJson = res.json.bind(res);
    res.json = function(body: unknown) {
      if (res.statusCode < 400) {
        try {
          const db = getDb();
          db.prepare(`
            INSERT INTO audit_log (id, user_id, action, table_name, record_id, new_values, ip_address)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            uuidv4(),
            req.user?.id || null,
            action,
            tableName,
            (body as Record<string, unknown>)?.id as string || null,
            JSON.stringify(req.body),
            req.ip
          );
        } catch (e) {
          // Audit failures are non-fatal
        }
      }
      return originalJson(body);
    };
    next();
  };
}
