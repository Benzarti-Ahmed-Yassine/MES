import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { getDb, logAudit } from '../database';
import { generateToken, authenticate, AuthRequest, requireRole } from '../middleware/auth';

const router = Router();

router.post('/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: 'Identifiant et mot de passe requis' });
    return;
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username) as any;
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ error: 'Identifiant ou mot de passe incorrect' });
    return;
  }
  const activeDelegations = db.prepare(`
    SELECT role_granted FROM delegations
    WHERE delegate_id = ? AND active = 1 AND date('now') BETWEEN start_date AND end_date
  `).all(user.id) as { role_granted: string }[];
  const scopes = db.prepare(`
    SELECT station_id FROM user_scopes WHERE user_id = ? AND station_id IS NOT NULL
  `).all(user.id) as { station_id: string }[];

  const token = generateToken({ id: user.id, username: user.username, role: user.role });
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      delegatedRoles: activeDelegations.map(d => d.role_granted),
      stationScopes: scopes.map(s => s.station_id),
    }
  });
});

router.get('/me', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const user = db.prepare('SELECT id, username, full_name, role, active FROM users WHERE id = ?').get(req.user!.id) as any;
  if (!user) { res.status(404).json({ error: 'Utilisateur non trouvé' }); return; }
  res.json({
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    active: user.active,
    delegatedRoles: req.user!.delegatedRoles || [],
    stationScopes: req.user!.stationScopes || [],
  });
});

router.get('/users', authenticate, requireRole('admin'), (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const users = db.prepare('SELECT id, username, full_name, role, active, created_at FROM users ORDER BY full_name').all() as any[];
  const scopes = db.prepare('SELECT user_id, station_id FROM user_scopes WHERE station_id IS NOT NULL').all() as any[];
  const enriched = users.map(u => ({
    ...u,
    station_ids: scopes.filter(s => s.user_id === u.id).map(s => s.station_id),
  }));
  res.json(enriched);
});

router.post('/users', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { username, password, fullName, role, station_ids } = req.body;
  if (!username || !password || !fullName || !role) { res.status(400).json({ error: 'Champs obligatoires manquants' }); return; }
  const db = getDb();
  const { v4: uuidv4 } = require('uuid');
  const hash = bcrypt.hashSync(password, 10);
  try {
    const id = uuidv4();
    db.prepare('INSERT INTO users (id, username, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?)').run(id, username, hash, fullName, role);
    if (Array.isArray(station_ids) && station_ids.length > 0) {
      const insScope = db.prepare('INSERT INTO user_scopes (id, user_id, station_id) VALUES (?, ?, ?)');
      station_ids.forEach((sid: string) => insScope.run(uuidv4(), id, sid));
    }
    logAudit({
      userId: req.user!.id,
      action: 'INSERT',
      module: 'Administration',
      tableName: 'users',
      recordId: id,
      newValues: { username, fullName, role, station_ids: station_ids || [] },
      reason: 'Création de compte utilisateur',
    });
    res.json({ id, username, fullName, role });
  } catch (e: any) {
    if (e.message?.includes('UNIQUE')) { res.status(409).json({ error: 'Identifiant déjà utilisé' }); }
    else { res.status(500).json({ error: 'Erreur serveur' }); }
  }
});

router.put('/users/:id', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { fullName, role, active, password, station_ids } = req.body;
  const db = getDb();
  const oldUser = db.prepare('SELECT username, full_name, role, active FROM users WHERE id=?').get(req.params.id) as any;
  if (!oldUser) { res.status(404).json({ error: 'Utilisateur non trouvé' }); return; }

  const tx = db.transaction(() => {
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      db.prepare(`UPDATE users SET full_name=?, role=?, active=?, password_hash=?, updated_at=datetime('now') WHERE id=?`).run(fullName, role, active ? 1 : 0, hash, req.params.id);
    } else {
      db.prepare(`UPDATE users SET full_name=?, role=?, active=?, updated_at=datetime('now') WHERE id=?`).run(fullName, role, active ? 1 : 0, req.params.id);
    }
    if (Array.isArray(station_ids)) {
      const { v4: uuidv4 } = require('uuid');
      db.prepare('DELETE FROM user_scopes WHERE user_id = ?').run(req.params.id);
      const ins = db.prepare('INSERT INTO user_scopes (id, user_id, station_id) VALUES (?, ?, ?)');
      station_ids.forEach((sid: string) => ins.run(uuidv4(), req.params.id, sid));
    }
  });
  tx();

  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: 'Administration',
    tableName: 'users',
    recordId: req.params.id,
    oldValues: oldUser,
    newValues: { fullName, role, active: active ? 1 : 0, passwordChanged: !!password, station_ids },
    reason: 'Modification de compte / privilèges',
  });
  res.json({ success: true });
});

router.put('/users/:id/scopes', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { station_ids } = req.body;
  const db = getDb();
  const { v4: uuidv4 } = require('uuid');
  const oldScopes = db.prepare('SELECT station_id FROM user_scopes WHERE user_id = ?').all(req.params.id);
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM user_scopes WHERE user_id = ?').run(req.params.id);
    if (Array.isArray(station_ids)) {
      const ins = db.prepare('INSERT INTO user_scopes (id, user_id, station_id) VALUES (?, ?, ?)');
      station_ids.forEach((sid: string) => ins.run(uuidv4(), req.params.id, sid));
    }
  });
  tx();
  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: 'Périmètres',
    tableName: 'user_scopes',
    recordId: req.params.id,
    oldValues: oldScopes,
    newValues: station_ids || [],
    reason: 'Mise à jour du périmètre de postes',
  });
  res.json({ success: true });
});

router.delete('/users/:id', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: 'Impossible de supprimer votre propre compte administrateur actif' });
    return;
  }
  const db = getDb();
  const oldUser = db.prepare('SELECT username, full_name, role FROM users WHERE id = ?').get(req.params.id) as any;
  const tx = db.transaction(() => {
    db.prepare('UPDATE production_entries SET created_by = ? WHERE created_by = ?').run(req.user!.id, req.params.id);
    db.prepare('UPDATE production_entries SET updated_by = NULL WHERE updated_by = ?').run(req.params.id);
    db.prepare('UPDATE quality_defects SET created_by = ? WHERE created_by = ?').run(req.user!.id, req.params.id);
    db.prepare('UPDATE audit_log SET user_id = NULL WHERE user_id = ?').run(req.params.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  });
  tx();
  logAudit({
    userId: req.user!.id,
    action: 'DELETE',
    module: 'Administration',
    tableName: 'users',
    recordId: req.params.id,
    oldValues: oldUser,
    reason: 'Suppression définitive de compte utilisateur',
  });
  res.json({ success: true });
});

// Temporary Delegations
router.get('/delegations', authenticate, requireRole('admin'), (_req: AuthRequest, res: Response) => {
  const rows = getDb().prepare(`
    SELECT d.*,
      u1.username as delegator_username, u1.full_name as delegator_name,
      u2.username as delegate_username, u2.full_name as delegate_name
    FROM delegations d
    JOIN users u1 ON u1.id = d.delegator_id
    JOIN users u2 ON u2.id = d.delegate_id
    ORDER BY d.created_at DESC
  `).all();
  res.json(rows);
});

router.post('/delegations', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { delegate_id, role_granted = 'chef_atelier', start_date, end_date, reason } = req.body;
  if (!delegate_id || !start_date || !end_date || !reason) {
    res.status(400).json({ error: 'Bénéficiaire, dates et motif obligatoires' });
    return;
  }
  const db = getDb();
  const { v4: uuidv4 } = require('uuid');
  const id = uuidv4();
  db.prepare(`
    INSERT INTO delegations (id, delegator_id, delegate_id, role_granted, start_date, end_date, reason, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, req.user!.id, delegate_id, role_granted, start_date, end_date, reason);

  logAudit({
    userId: req.user!.id,
    action: 'INSERT',
    module: 'Délégation',
    tableName: 'delegations',
    recordId: id,
    newValues: { delegate_id, role_granted, start_date, end_date },
    reason,
  });
  res.json({ id, success: true });
});

router.delete('/delegations/:id', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  getDb().prepare('UPDATE delegations SET active = 0 WHERE id = ?').run(req.params.id);
  logAudit({
    userId: req.user!.id,
    action: 'UPDATE',
    module: 'Délégation',
    tableName: 'delegations',
    recordId: req.params.id,
    newValues: { active: 0 },
    reason: 'Révocation de délégation temporaire',
  });
  res.json({ success: true });
});

// Admin Impersonation: access any active user account without password
router.post('/impersonate/:id', authenticate, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const target = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(req.params.id) as any;
  if (!target) {
    res.status(404).json({ error: 'Compte introuvable ou inactif' });
    return;
  }
  const activeDelegations = db.prepare(`
    SELECT role_granted FROM delegations
    WHERE delegate_id = ? AND active = 1 AND date('now') BETWEEN start_date AND end_date
  `).all(target.id) as { role_granted: string }[];
  const scopes = db.prepare(`
    SELECT station_id FROM user_scopes WHERE user_id = ? AND station_id IS NOT NULL
  `).all(target.id) as { station_id: string }[];

  const token = generateToken({ id: target.id, username: target.username, role: target.role });
  logAudit({
    userId: req.user!.id,
    action: 'IMPERSONATE',
    module: 'Sécurité',
    tableName: 'users',
    recordId: target.id,
    newValues: { targetUsername: target.username, targetRole: target.role },
    reason: 'Accès administrateur au compte sans permission préalable',
  });

  res.json({
    token,
    user: {
      id: target.id,
      username: target.username,
      fullName: target.full_name,
      role: target.role,
      delegatedRoles: activeDelegations.map(d => d.role_granted),
      stationScopes: scopes.map(s => s.station_id),
    }
  });
});

router.put('/change-password', authenticate, (req: AuthRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as any;
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    res.status(401).json({ error: 'Mot de passe actuel incorrect' }); return;
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare(`UPDATE users SET password_hash=?, updated_at=datetime('now') WHERE id=?`).run(hash, req.user!.id);
  res.json({ success: true });
});

export default router;
