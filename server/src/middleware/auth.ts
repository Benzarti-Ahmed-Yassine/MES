import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getDb, logAudit } from '../database';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
    delegatedRoles?: string[];
    stationScopes?: string[];
  };
}

const JWT_SECRET = process.env.JWT_SECRET || 'livebox-monitor-secret-2024-change-in-prod';

export function generateToken(user: { id: string; username: string; role: string }): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '12h' });
}

export function hasRole(req: AuthRequest, ...roles: string[]): boolean {
  if (!req.user) return false;
  const userRoles = [req.user.role, ...(req.user.delegatedRoles || [])];
  return roles.some(r => {
    if (r.endsWith('*')) {
      const prefix = r.slice(0, -1);
      return userRoles.some(ur => ur.startsWith(prefix));
    }
    return userRoles.includes(r);
  });
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token manquant' });
    return;
  }
  try {
    const decoded = jwt.verify(auth.slice(7), JWT_SECRET) as { id: string; username: string; role: string };
    const db = getDb();
    const dbUser = db.prepare('SELECT id, username, role, active FROM users WHERE id = ?').get(decoded.id) as any;
    if (!dbUser || dbUser.active !== 1) {
      res.status(401).json({ error: 'Compte désactivé ou inexistant' });
      return;
    }

    const activeDelegations = db.prepare(`
      SELECT role_granted FROM delegations
      WHERE delegate_id = ? AND active = 1 AND date('now') BETWEEN start_date AND end_date
    `).all(dbUser.id) as { role_granted: string }[];

    const scopes = db.prepare(`
      SELECT station_id FROM user_scopes WHERE user_id = ? AND station_id IS NOT NULL
    `).all(dbUser.id) as { station_id: string }[];

    req.user = {
      id: dbUser.id,
      username: dbUser.username,
      role: dbUser.role,
      delegatedRoles: activeDelegations.map(d => d.role_granted),
      stationScopes: scopes.map(s => s.station_id),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!hasRole(req, ...roles)) {
      logAudit({
        userId: req.user?.id,
        action: 'ACCESS_DENIED',
        module: 'Sécurité',
        tableName: 'api_route',
        recordId: req.originalUrl,
        reason: `Rôle insuffisant (${req.user?.role || 'anonyme'}) pour ${req.method} ${req.originalUrl}`,
        result: 'Refusé',
        ipAddress: req.ip,
      });
      res.status(403).json({ error: 'Accès refusé : privilèges insuffisants' });
      return;
    }
    next();
  };
}
